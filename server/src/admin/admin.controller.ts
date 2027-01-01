import { BadRequestException, Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common';
import type { Prisma, User, UserStatus } from '@prisma/client';
import { AdminOnly, CurrentUser } from '../common/auth';
import { config } from '../common/config';
import { parseRiotId, publicUser, riotIdOf } from '../common/serialize';
import { PrismaService } from '../prisma/prisma.service';
import { RiotApiClient } from '../riot/riot-api.client';
import { RiotService } from '../riot/riot.service';
import { TournamentService } from '../riot/tournament.service';
import { blendedInitialMmr, initialMmrFromTier, initialMmrOfUser } from '../domain/mmr';
import { PeakTierDto, peakTierData } from '../auth/auth.dto';
import { claimGuestPlays } from '../matches/guest-plays';
import { StatsService } from '../users/stats.service';
import { adminLog } from '../common/admin-log';
import { ApproveDto, MmrAdjustDto, OptionalReasonDto, PositionsDto, ReasonDto, ResetPasswordDto, RoleDto } from './admin.dto';
import bcrypt from 'bcryptjs';
import { POSITION_LABEL } from '../domain/positions';

const STATUSES: UserStatus[] = ['PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED', 'LEFT'];

@AdminOnly()
@Controller('admin')
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly riot: RiotService,
    private readonly api: RiotApiClient,
    private readonly tournament: TournamentService,
    private readonly stats: StatsService,
  ) {}

  private async user(id: string) {
    const u = await this.prisma.user.findUnique({ where: { id: BigInt(id) } });
    if (!u) throw new NotFoundException('회원을 찾을 수 없어요');
    return u;
  }

  @Get('summary')
  async summary() {
    const [pending, nicknameRequests, peakRequests, lockedMatches] = await Promise.all([
      this.prisma.user.count({ where: { status: 'PENDING' } }),
      this.prisma.nicknameRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.peakTierRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.match.count({ where: { status: 'LOCKED', games: { none: {} } } }),
    ]);
    return {
      pending,
      nicknameRequests,
      peakRequests,
      lockedMatches,
      riot: {
        keyConfigured: this.api.enabled,
        tournamentMode: this.tournament.mode,
        canIssueCodes: this.tournament.canIssueCodes,
        canFetchResults: this.tournament.canFetchResults,
        limiter: this.api.limiterUsage(),
        platform: config.riot.platform,
      },
    };
  }

  // ---------- 가입 승인 ----------
  @Get('users')
  async users(@Query('status') status?: string) {
    // 커뮤니티 봇 계정은 관리자 명단에도 안 보이게
    const where = { isBot: false, ...(status && STATUSES.includes(status as UserStatus) ? { status: status as UserStatus } : {}) };
    const [list, rec] = await Promise.all([
      this.prisma.user.findMany({ where, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }] }),
      this.stats.riftRecords(),
    ]);
    const lastPlayed = await this.prisma.matchParticipant.groupBy({
      by: ['userId'],
      where: { match: { status: 'COMPLETED', kind: { not: 'PARTY' } }, entryStatus: 'JOINED' },
      _max: { matchId: true },
    });
    const lastMatchIds = lastPlayed.map((l) => l._max.matchId).filter((x): x is bigint => x !== null);
    const matches = await this.prisma.match.findMany({ where: { id: { in: lastMatchIds } }, select: { id: true, scheduledAt: true } });
    const when = new Map(matches.map((m) => [m.id.toString(), m.scheduledAt]));
    const lastByUser = new Map(lastPlayed.map((l) => [l.userId.toString(), l._max.matchId ? when.get(l._max.matchId.toString()) : null]));
    return list.map((u) => ({
      // 승패는 협곡 내전만 센다 (칼바람 제외)
      ...this.stats.withRiftRecord(publicUser(u), rec),
      loginId: u.loginId,
      rejectReason: u.rejectReason,
      lastPlayedAt: lastByUser.get(u.id.toString()) ?? null,
      // 최고 티어로 계산한 초기 점수 (관리자가 승인할 때 참고)
      peakInitialMmr: u.peakTier ? initialMmrFromTier(u.peakTier, u.peakRank, u.peakLp) : null,
    }));
  }

  @Post('users/:id/recheck-tier')
  @HttpCode(200)
  async recheck(@CurrentUser() admin: User, @Param('id') id: string) {
    const u = await this.user(id);
    await adminLog(this.prisma, admin, '티어 다시 조회', riotIdOf(u));
    const look = await this.riot.lookupTier(u.riotGameName, u.riotTagLine, true);
    if (look.exists === false) {
      await this.prisma.user.update({ where: { id: u.id }, data: { tierStatus: 'FAILED', tierCheckedAt: new Date() } });
      return { ...look, message: '라이엇 ID를 찾을 수 없어요 (닉네임이 바뀌었을 수 있어요)' };
    }
    const data: any = { tierCheckedAt: new Date() };
    if (look.tierStatus !== 'FAILED') {
      data.tierStatus = look.tierStatus;
      data.soloTier = look.tier;
      data.soloRank = look.rank;
      data.soloLp = look.lp;
    }
    if (look.account) {
      const clash = await this.prisma.user.findFirst({ where: { riotPuuid: look.account.puuid, NOT: { id: u.id } } });
      if (clash) return { ...look, message: `이 라이엇 계정은 이미 다른 회원(${riotIdOf(clash)})이 쓰고 있어요` };
      data.riotPuuid = look.account.puuid;
      data.riotGameName = look.account.gameName;
      data.riotTagLine = look.account.tagLine;
      data.nickname = `${look.account.gameName}#${look.account.tagLine}`;
    }
    // 승인 전이면 제안 점수도 다시 맞춘다. 승인된 회원의 내전MMR은 바꾸지 않는다.
    if (u.status === 'PENDING' && look.tierStatus !== 'FAILED') data.mmr = blendedInitialMmr({ tier: look.tier, rank: look.rank, lp: look.lp }, { tier: u.peakTier, rank: u.peakRank, lp: u.peakLp });
    const updated = await this.prisma.user.update({ where: { id: u.id }, data });
    return { ...look, user: publicUser(updated) };
  }

  @Post('users/:id/approve')
  @HttpCode(200)
  async approve(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: ApproveDto) {
    const u = await this.user(id);
    if (u.status !== 'PENDING' && u.status !== 'REJECTED') throw new BadRequestException('승인 대기 중인 회원이 아니에요');
    const tierText = u.soloTier ? `${u.soloTier}${u.soloRank ? ' ' + u.soloRank : ''}` : u.tierStatus === 'UNRANKED' ? '언랭' : '티어 조회 실패';
    const updated = await this.prisma.$transaction(async (tx) => {
      const already = await tx.mmrHistory.count({ where: { userId: u.id, type: 'INITIAL' } });
      const res = await tx.user.update({
        where: { id: u.id },
        data: { status: 'ACTIVE', mmr: dto.initialMmr, approvedById: admin.id, approvedAt: new Date(), rejectReason: null },
      });
      if (!already) {
        await tx.mmrHistory.create({
          data: { userId: u.id, type: 'INITIAL', mmrBefore: dto.initialMmr, mmrAfter: dto.initialMmr, delta: 0, reason: `초기 점수 (${tierText})`, createdById: admin.id },
        });
      }
      // 가입 전에 게스트로 뛴 경기 전적을 붙인다 (레이팅은 그대로)
      if (await claimGuestPlays(tx, res)) return tx.user.findUniqueOrThrow({ where: { id: u.id } });
      return res;
    });
    await adminLog(this.prisma, admin, '가입 승인', `${riotIdOf(u)} · 처음 레이팅 ${dto.initialMmr}`);
    return publicUser(updated);
  }

  @Post('users/:id/reject')
  @HttpCode(200)
  async reject(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: ReasonDto) {
    const u = await this.user(id);
    if (u.status !== 'PENDING') throw new BadRequestException('승인 대기 중인 회원만 거절할 수 있어요');
    const updated = await this.prisma.user.update({ where: { id: u.id }, data: { status: 'REJECTED', rejectReason: dto.reason } });
    await adminLog(this.prisma, admin, '가입 거절', `${riotIdOf(u)} · 사유: ${dto.reason}`);
    return publicUser(updated);
  }

  // ---------- 회원 관리 ----------
  @Post('users/:id/suspend')
  @HttpCode(200)
  async suspend(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: ReasonDto) {
    const u = await this.user(id);
    if (u.id === admin.id) throw new BadRequestException('자기 자신은 정지할 수 없어요');
    // 다음 요청부터 바로 막힌다 (가드가 매 요청 상태를 확인)
    const updated = await this.prisma.user.update({ where: { id: u.id }, data: { status: 'SUSPENDED', rejectReason: dto.reason } });
    await adminLog(this.prisma, admin, '회원 정지', `${riotIdOf(u)} · 사유: ${dto.reason}`);
    return publicUser(updated);
  }

  @Post('users/:id/restore')
  @HttpCode(200)
  async restore(@CurrentUser() admin: User, @Param('id') id: string) {
    const u = await this.user(id);
    if (u.status !== 'SUSPENDED' && u.status !== 'LEFT') throw new BadRequestException('정지·탈퇴 회원만 복구할 수 있어요');
    if (u.loginId.startsWith('left_')) throw new BadRequestException('스스로 탈퇴해 정보가 지워진 계정은 복구할 수 없어요. 다시 가입해야 해요');
    const hadInitial = await this.prisma.mmrHistory.count({ where: { userId: u.id, type: 'INITIAL' } });
    if (!hadInitial) throw new BadRequestException('승인된 적 없는 회원이에요. 가입 승인에서 처리해 주세요');
    const updated = await this.prisma.user.update({ where: { id: u.id }, data: { status: 'ACTIVE', rejectReason: null } });
    await adminLog(this.prisma, admin, '회원 복구', `${riotIdOf(u)} · ${u.status === 'LEFT' ? '탈퇴' : '정지'} → 활동`);
    return publicUser(updated);
  }

  @Post('users/:id/leave')
  @HttpCode(200)
  async markLeft(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: OptionalReasonDto) {
    const u = await this.user(id);
    if (u.id === admin.id) throw new BadRequestException('자기 자신은 처리할 수 없어요');
    const updated = await this.prisma.user.update({ where: { id: u.id }, data: { status: 'LEFT', rejectReason: dto.reason || null } });
    await adminLog(this.prisma, admin, '탈퇴 처리', `${riotIdOf(u)}${dto.reason ? ` · 사유: ${dto.reason}` : ''}`);
    return publicUser(updated);
  }

  @Post('users/:id/role')
  @HttpCode(200)
  async role(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: RoleDto) {
    const u = await this.user(id);
    if (u.id === admin.id && dto.role !== 'ADMIN') {
      const admins = await this.prisma.user.count({ where: { role: 'ADMIN', status: 'ACTIVE' } });
      if (admins <= 1) throw new BadRequestException('마지막 관리자는 권한을 내려놓을 수 없어요');
    }
    if (u.status !== 'ACTIVE' && dto.role === 'ADMIN') throw new BadRequestException('활동 중인 회원만 관리자로 지정할 수 있어요');
    const updated = await this.prisma.user.update({ where: { id: u.id }, data: { role: dto.role } });
    const roleName = (r: string) => (r === 'ADMIN' ? '관리자' : '일반 회원');
    await adminLog(this.prisma, admin, '권한 변경', `${riotIdOf(u)} · ${roleName(u.role)} → ${roleName(dto.role)}`);
    return publicUser(updated);
  }

  /**
   * 관리자가 회원의 최고 티어를 고친다.
   * 처음 점수(현재 60% + 최고 40%)가 달라진 만큼 내전레이팅도 같이 옮긴다. 경기로 얻고 잃은 점수는 그대로 남는다.
   */
  @Post('users/:id/peak-tier')
  @HttpCode(200)
  async peakTier(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: PeakTierDto) {
    const u = await this.user(id);
    const peak = peakTierData(dto.peakTier, dto.peakRank, dto.peakLp);
    const updated = await this.prisma.$transaction((tx) => this.applyPeak(tx, u.id, peak, admin, '관리자가 최고 티어를 수정해 처음 점수 다시 계산'));
    await adminLog(this.prisma, admin, '최고 티어 수정', `${riotIdOf(u)} · ${tierLabel(u.peakTier, u.peakRank, u.peakLp)} → ${tierLabel(peak.peakTier, peak.peakRank, peak.peakLp)} · 레이팅 ${signed(updated.mmr - u.mmr)}`);
    return { ...publicUser(updated), mmrDelta: updated.mmr - u.mmr };
  }

  /** 최고 티어를 바꾸고, 처음 점수가 달라진 만큼 내전레이팅을 옮긴다 */
  private async applyPeak(tx: Prisma.TransactionClient, userId: bigint, peak: ReturnType<typeof peakTierData>, admin: User, reason: string) {
    const cur = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const diff = initialMmrOfUser({ ...cur, ...peak }) - initialMmrOfUser(cur);
    const data: any = { ...peak };
    if (diff !== 0) {
      data.mmr = cur.mmr + diff;
      if (cur.status !== 'PENDING') {
        await tx.mmrHistory.create({
          data: { userId: cur.id, type: 'MANUAL', mmrBefore: cur.mmr, mmrAfter: cur.mmr + diff, delta: diff, reason, createdById: admin.id },
        });
      }
    }
    return tx.user.update({ where: { id: userId }, data });
  }

  // ---------- 최고 티어 변경 신청 ----------
  @Get('peak-requests')
  async peakRequests() {
    const list = await this.prisma.peakTierRequest.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 100,
      include: { user: true },
    });
    return list.map((r) => {
      const next = initialMmrOfUser({ ...r.user, peakTier: r.peakTier, peakRank: r.peakRank, peakLp: r.peakLp });
      return {
        id: r.id.toString(),
        user: publicUser(r.user),
        old: { peakTier: r.oldTier, peakRank: r.oldRank, peakLp: r.oldLp },
        next: { peakTier: r.peakTier, peakRank: r.peakRank, peakLp: r.peakLp },
        mmrDelta: next - initialMmrOfUser(r.user),
        createdAt: r.createdAt,
      };
    });
  }

  @Post('peak-requests/:id/approve')
  @HttpCode(200)
  async approvePeak(@CurrentUser() admin: User, @Param('id') id: string) {
    const req = await this.prisma.peakTierRequest.findUnique({ where: { id: BigInt(id) } });
    if (!req || req.status !== 'PENDING') throw new NotFoundException('처리할 신청이 없어요');
    const peak = { peakTier: req.peakTier, peakRank: req.peakRank, peakLp: req.peakLp } as ReturnType<typeof peakTierData>;
    const before = await this.user(req.userId.toString());
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.peakTierRequest.update({ where: { id: req.id }, data: { status: 'APPROVED', reviewedById: admin.id, reviewedAt: new Date() } });
      return this.applyPeak(tx, req.userId, peak, admin, '최고 티어 변경 신청 승인으로 처음 점수 다시 계산');
    });
    await adminLog(this.prisma, admin, '최고 티어 신청 승인', `${riotIdOf(before)} · ${tierLabel(req.oldTier, req.oldRank, req.oldLp)} → ${tierLabel(req.peakTier, req.peakRank, req.peakLp)} · 레이팅 ${signed(updated.mmr - before.mmr)}`);
    return { ok: true, mmrDelta: updated.mmr - before.mmr };
  }

  @Post('peak-requests/:id/reject')
  @HttpCode(200)
  async rejectPeak(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: ReasonDto) {
    const req = await this.prisma.peakTierRequest.findUnique({ where: { id: BigInt(id) } });
    if (!req || req.status !== 'PENDING') throw new NotFoundException('처리할 신청이 없어요');
    await this.prisma.peakTierRequest.update({
      where: { id: req.id },
      data: { status: 'REJECTED', reviewedById: admin.id, reviewedAt: new Date(), rejectReason: dto.reason },
    });
    const who = await this.prisma.user.findUnique({ where: { id: req.userId } });
    await adminLog(this.prisma, admin, '최고 티어 신청 거절', `${who ? riotIdOf(who) : req.userId.toString()} · ${tierLabel(req.peakTier, req.peakRank, req.peakLp)} 신청 · 사유: ${dto.reason}`);
    return { ok: true };
  }

  /** 관리자가 멤버의 주·부 포지션을 바꾼다 */
  @Post('users/:id/positions')
  @HttpCode(200)
  async positions(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: PositionsDto) {
    if (dto.mainPosition === dto.subPosition && dto.mainPosition !== 'FILL') throw new BadRequestException('주 포지션과 부 포지션을 다르게 골라 주세요');
    const u = await this.user(id);
    const updated = await this.prisma.user.update({ where: { id: u.id }, data: { mainPosition: dto.mainPosition as any, subPosition: dto.subPosition as any } });
    const label = (p: string) => POSITION_LABEL[p as keyof typeof POSITION_LABEL] ?? p;
    await adminLog(this.prisma, admin, '포지션 변경', `${riotIdOf(u)} · ${label(u.mainPosition)}/${label(u.subPosition)} → ${label(dto.mainPosition)}/${label(dto.subPosition)}`);
    return publicUser(updated);
  }

  /** 관리자가 회원 비밀번호를 임시 비밀번호로 초기화한다. 그 회원의 로그인은 모두 풀린다 (비밀번호는 기록하지 않음) */
  @Post('users/:id/password-reset')
  @HttpCode(200)
  async resetPassword(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: ResetPasswordDto) {
    const u = await this.user(id);
    if (u.isBot) throw new BadRequestException('봇 계정은 서버에서 npm run bot:password로 바꿔 주세요');
    await this.prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(dto.password, 10) } });
    await this.prisma.session.deleteMany({ where: { data: { contains: `"userId":"${u.id}"` } } });
    await adminLog(this.prisma, admin, '비밀번호 초기화', riotIdOf(u));
    return { ok: true };
  }

  @Post('users/:id/mmr-adjust')
  @HttpCode(200)
  async adjust(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: MmrAdjustDto) {
    if (dto.delta === 0) throw new BadRequestException('바꿀 점수를 적어 주세요');
    const u = await this.user(id);
    const updated = await this.prisma.$transaction(async (tx) => {
      const cur = await tx.user.findUniqueOrThrow({ where: { id: u.id } });
      const after = cur.mmr + dto.delta;
      await tx.mmrHistory.create({
        data: { userId: u.id, type: 'MANUAL', mmrBefore: cur.mmr, mmrAfter: after, delta: dto.delta, reason: dto.reason, createdById: admin.id },
      });
      return tx.user.update({ where: { id: u.id }, data: { mmr: after } });
    });
    await adminLog(this.prisma, admin, '레이팅 조정', `${riotIdOf(u)} · ${u.mmr} → ${updated.mmr} (${signed(dto.delta)}) · 사유: ${dto.reason}`);
    return publicUser(updated);
  }

  // ---------- 닉네임 변경 신청 ----------
  @Get('nickname-requests')
  async nicknameRequests(@Query('all') all?: string) {
    const list = await this.prisma.nicknameRequest.findMany({
      where: all ? {} : { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { user: { select: { id: true, riotGameName: true, riotTagLine: true } }, reviewedBy: { select: { riotGameName: true, riotTagLine: true } } },
    });
    return list.map((r) => ({
      id: r.id.toString(),
      userId: r.userId.toString(),
      currentNickname: riotIdOf(r.user),
      oldNickname: r.oldNickname,
      newNickname: r.newNickname,
      status: r.status,
      reviewedBy: r.reviewedBy ? riotIdOf(r.reviewedBy) : null,
      reviewedAt: r.reviewedAt,
      rejectReason: r.rejectReason,
      createdAt: r.createdAt,
    }));
  }

  @Post('nickname-requests/:id/approve')
  @HttpCode(200)
  async approveNickname(@CurrentUser() admin: User, @Param('id') id: string) {
    const req = await this.prisma.nicknameRequest.findUnique({ where: { id: BigInt(id) } });
    if (!req || req.status !== 'PENDING') throw new NotFoundException('처리할 신청이 없어요');
    const parsed = parseRiotId(req.newNickname);
    if (!parsed) throw new BadRequestException('라이엇 ID 형식이 올바르지 않아요. 거절해 주세요');
    const taken = await this.prisma.user.findFirst({ where: { riotGameName: parsed.gameName, riotTagLine: parsed.tagLine, NOT: { id: req.userId } } });
    if (taken) throw new BadRequestException('그 라이엇 ID로 가입한 다른 회원이 있어요. 거절해 주세요');
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: req.userId },
        data: { riotGameName: parsed.gameName, riotTagLine: parsed.tagLine, nickname: req.newNickname },
      }),
      this.prisma.nicknameRequest.update({ where: { id: req.id }, data: { status: 'APPROVED', reviewedById: admin.id, reviewedAt: new Date() } }),
    ]);
    await adminLog(this.prisma, admin, '라이엇 ID 변경 승인', `${req.oldNickname ?? ''} → ${req.newNickname}`);
    return { ok: true };
  }

  @Post('nickname-requests/:id/reject')
  @HttpCode(200)
  async rejectNickname(@CurrentUser() admin: User, @Param('id') id: string, @Body() dto: ReasonDto) {
    const req = await this.prisma.nicknameRequest.findUnique({ where: { id: BigInt(id) } });
    if (!req || req.status !== 'PENDING') throw new NotFoundException('처리할 신청이 없어요');
    await this.prisma.nicknameRequest.update({
      where: { id: req.id },
      data: { status: 'REJECTED', reviewedById: admin.id, reviewedAt: new Date(), rejectReason: dto.reason },
    });
    await adminLog(this.prisma, admin, '라이엇 ID 변경 거절', `${req.oldNickname ?? ''} → ${req.newNickname} 신청 · 사유: ${dto.reason}`);
    return { ok: true };
  }

  // ---------- 활동 로그 ----------
  @Get('logs')
  async logs(@Query('page') pageQ?: string, @Query('action') action?: string) {
    const size = 50;
    const page = Math.max(1, parseInt(pageQ || '1', 10) || 1);
    const where = action ? { action } : {};
    const [total, rows, actions] = await Promise.all([
      this.prisma.adminLog.count({ where }),
      this.prisma.adminLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * size,
        take: size,
        include: { actor: { select: { id: true, riotGameName: true, riotTagLine: true } } },
      }),
      this.prisma.adminLog.groupBy({ by: ['action'], _count: { _all: true }, orderBy: { action: 'asc' } }),
    ]);
    return {
      page,
      pages: Math.max(1, Math.ceil(total / size)),
      total,
      actions: actions.map((a) => a.action),
      items: rows.map((r) => ({
        id: r.id.toString(),
        actorId: r.actorId.toString(),
        actor: riotIdOf(r.actor),
        action: r.action,
        detail: r.detail,
        at: r.createdAt,
      })),
    };
  }
}

function signed(n: number) {
  return n > 0 ? `+${n}` : `${n}`;
}

const TIER_KO: Record<string, string> = {
  IRON: '아이언', BRONZE: '브론즈', SILVER: '실버', GOLD: '골드', PLATINUM: '플래티넘', EMERALD: '에메랄드',
  DIAMOND: '다이아몬드', MASTER: '마스터', GRANDMASTER: '그랜드마스터', CHALLENGER: '챌린저',
};

function tierLabel(tier: string | null, rank: string | null, lp: number | null) {
  if (!tier) return '없음';
  const name = TIER_KO[tier] ?? tier;
  const master = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(tier);
  return master ? `${name} ${lp ?? 0}LP` : `${name}${rank ? ' ' + rank : ''}`;
}
