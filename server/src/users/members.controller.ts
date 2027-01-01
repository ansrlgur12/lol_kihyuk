import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { IsIn, IsString, Length } from 'class-validator';
import type { Position, User } from '@prisma/client';
import { CurrentUser } from '../common/auth';
import { config } from '../common/config';
import { parseRiotId, publicUser, riotIdOf, selfUser } from '../common/serialize';
import { POSITIONS, SUB_POSITIONS } from '../domain/positions';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { RiotService } from '../riot/riot.service';
import { StatsService } from './stats.service';
import { PeakTierDto, peakTierData } from '../auth/auth.dto';
import { seriesTitle, titleSelect } from '../matches/sides';

class PositionsDto {
  @IsIn(POSITIONS)
  mainPosition: string;
  @IsIn(SUB_POSITIONS)
  subPosition: string;
}

/** 롤에서 라이엇 ID를 바꿨을 때 사이트에도 반영해 달라는 신청 */
class RiotIdChangeDto {
  @IsString()
  @Length(5, 30)
  newRiotId: string;
}

@Controller()
export class MembersController {
  constructor(private readonly prisma: PrismaService, private readonly riot: RiotService, private readonly stats: StatsService, private readonly push: PushService) {}

  @Get('ranking')
  async ranking() {
    // 판수·승패·최소 판수는 협곡 내전만 센다 (칼바람 제외)
    const rec = await this.stats.riftRecords();
    const r = (u: User) => rec.get(u.id.toString()) ?? { games: 0, wins: 0 };
    const users = (await this.prisma.user.findMany({ where: { status: 'ACTIVE', isBot: false }, orderBy: [{ mmr: 'desc' }, { id: 'asc' }] })).sort(
      (a, b) => b.mmr - a.mmr || r(b).wins - r(a).wins || Number(a.id - b.id),
    );
    const qualified = users.filter((u) => r(u).games >= config.rankingMinGames);
    const rest = users.filter((u) => r(u).games < config.rankingMinGames);
    const streaks = await this.stats.streaks(users.map((u) => u.id));
    const row = (u: User, rank: number | null) => {
      const x = r(u);
      return {
        rank,
        ...publicUser(u),
        games: x.games,
        wins: x.wins,
        losses: x.games - x.wins,
        winRate: x.games ? Math.round((x.wins / x.games) * 100) : 0,
        streak: streaks.get(u.id.toString()) ?? 0,
      };
    };
    return {
      minGames: config.rankingMinGames,
      ranked: qualified.map((u, i) => row(u, i + 1)),
      provisional: rest.map((u) => row(u, null)),
    };
  }

  @Get('members')
  async list() {
    // 승패는 협곡 내전만 센다 (칼바람 제외)
    const [users, rec] = await Promise.all([
      this.prisma.user.findMany({ where: { status: 'ACTIVE', isBot: false }, orderBy: { riotGameName: 'asc' } }),
      this.stats.riftRecords(),
    ]);
    return users.map((u) => this.stats.withRiftRecord(publicUser(u), rec));
  }

  @Get('members/me')
  async me(@CurrentUser() user: User) {
    const pending = await this.prisma.nicknameRequest.findFirst({ where: { userId: user.id, status: 'PENDING' } });
    const last = await this.prisma.nicknameRequest.findFirst({ where: { userId: user.id, status: { not: 'PENDING' } }, orderBy: { reviewedAt: 'desc' } });
    const peakPending = await this.prisma.peakTierRequest.findFirst({ where: { userId: user.id, status: 'PENDING' } });
    const peakLast = await this.prisma.peakTierRequest.findFirst({ where: { userId: user.id, status: { not: 'PENDING' } }, orderBy: { reviewedAt: 'desc' } });
    return {
      user: selfUser(user),
      nicknameRequest: pending ? { id: pending.id.toString(), newNickname: pending.newNickname, createdAt: pending.createdAt } : null,
      peakRequest: peakPending ? { peakTier: peakPending.peakTier, peakRank: peakPending.peakRank, peakLp: peakPending.peakLp, createdAt: peakPending.createdAt } : null,
      lastPeakDecision: peakLast
        ? { peakTier: peakLast.peakTier, peakRank: peakLast.peakRank, peakLp: peakLast.peakLp, status: peakLast.status, rejectReason: peakLast.rejectReason, reviewedAt: peakLast.reviewedAt }
        : null,
      lastNicknameDecision: last ? { newNickname: last.newNickname, status: last.status, rejectReason: last.rejectReason, reviewedAt: last.reviewedAt } : null,
    };
  }

  @Patch('members/me/positions')
  async positions(@CurrentUser() user: User, @Body() dto: PositionsDto) {
    if (dto.mainPosition === dto.subPosition && dto.mainPosition !== 'FILL') throw new BadRequestException('주 포지션과 부 포지션을 다르게 골라 주세요');
    const u = await this.prisma.user.update({
      where: { id: user.id },
      data: { mainPosition: dto.mainPosition as Position, subPosition: dto.subPosition as Position },
    });
    return selfUser(u);
  }

  /**
   * 라이엇 ID 변경 반영 신청. 새 라이엇 ID가 실제로 있고, 지금 연결된 계정(puuid)과 같은 계정인지 확인한 뒤
   * 관리자 승인을 기다린다.
   */
  @Post('members/me/nickname-request')
  async requestRiotIdChange(@CurrentUser() user: User, @Body() dto: RiotIdChangeDto) {
    const parsed = parseRiotId(dto.newRiotId);
    if (!parsed) throw new BadRequestException('라이엇 ID는 닉네임#태그 형식으로 적어 주세요');
    let gameName = parsed.gameName;
    let tagLine = parsed.tagLine;
    if (`${gameName}#${tagLine}`.toLowerCase() === riotIdOf(user).toLowerCase()) throw new BadRequestException('지금 라이엇 ID와 같아요');
    if (await this.prisma.nicknameRequest.findFirst({ where: { userId: user.id, status: 'PENDING' } })) {
      throw new BadRequestException('처리 중인 변경 신청이 있어요');
    }
    if (this.riot.enabled) {
      const look = await this.riot.lookupTier(gameName, tagLine, true);
      if (look.exists === false) throw new BadRequestException('라이엇 ID를 찾을 수 없어요. 롤에서 바꾼 ID를 정확히 적어 주세요');
      if (look.account) {
        if (user.riotPuuid && look.account.puuid !== user.riotPuuid) {
          throw new BadRequestException('지금 연결된 계정과 다른 라이엇 계정이에요. 같은 계정에서 바꾼 ID만 반영할 수 있어요');
        }
        gameName = look.account.gameName;
        tagLine = look.account.tagLine;
      }
    }
    const taken = await this.prisma.user.findFirst({ where: { riotGameName: gameName, riotTagLine: tagLine, NOT: { id: user.id } } });
    if (taken) throw new BadRequestException('그 라이엇 ID로 가입한 다른 회원이 있어요');
    const r = await this.prisma.nicknameRequest.create({
      data: { userId: user.id, oldNickname: riotIdOf(user), newNickname: `${gameName}#${tagLine}` },
    });
    this.push.adminRequest('라이엇 ID 변경 신청', `${r.oldNickname} → ${r.newNickname}`, 'riotid');
    return { id: r.id.toString(), newNickname: r.newNickname };
  }

  /** 직전 3시즌 최고 티어는 가입할 때만 직접 정하고, 그 뒤에는 변경 신청 → 관리자 승인 */
  @Post('members/me/peak-request')
  async requestPeak(@CurrentUser() user: User, @Body() dto: PeakTierDto) {
    const peak = peakTierData(dto.peakTier, dto.peakRank, dto.peakLp);
    if (peak.peakTier === user.peakTier && peak.peakRank === user.peakRank && peak.peakLp === user.peakLp) {
      throw new BadRequestException('지금 최고 티어와 같아요');
    }
    if (await this.prisma.peakTierRequest.findFirst({ where: { userId: user.id, status: 'PENDING' } })) {
      throw new BadRequestException('처리 중인 변경 신청이 있어요');
    }
    const r = await this.prisma.peakTierRequest.create({
      data: { userId: user.id, oldTier: user.peakTier, oldRank: user.peakRank, oldLp: user.peakLp, ...peak },
    });
    this.push.adminRequest('최고 티어 변경 신청', riotIdOf(user), 'peak');
    return { id: r.id.toString() };
  }

  @Get('members/:id')
  async profile(@Param('id') id: string) {
    const u = await this.prisma.user.findUnique({ where: { id: BigInt(id) } });
    if (!u || u.status === 'PENDING' || u.status === 'REJECTED') throw new NotFoundException('회원을 찾을 수 없어요');
    const [stats, allHistory, rec, actives] = await Promise.all([
      this.stats.memberStats(u.id),
      this.prisma.mmrHistory.findMany({ where: { userId: u.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { match: { select: { ...titleSelect, mapType: true } } } }),
      this.stats.riftRecords(),
      this.prisma.user.findMany({ where: { status: 'ACTIVE', isBot: false }, select: { id: true, mmr: true } }),
    ]);
    // 레이팅 추이에는 칼바람 경기를 넣지 않는다
    const history = allHistory.filter((h) => !(h.type === 'MATCH' && h.match?.mapType === 'HOWLING_ABYSS'));
    const qualifies = (id: bigint) => (rec.get(id.toString())?.games ?? 0) >= config.rankingMinGames;
    const rank = u.status === 'ACTIVE' && qualifies(u.id) ? actives.filter((x) => qualifies(x.id) && x.mmr > u.mmr).length : null;
    return {
      user: this.stats.withRiftRecord(publicUser(u), rec),
      ranking: rank === null ? null : rank + 1,
      stats,
      mmrHistory: history.map((h) => ({
        id: h.id.toString(),
        type: h.type,
        matchId: h.matchId?.toString() ?? null,
        matchTitle: h.match ? seriesTitle(h.match) : null,
        before: h.mmrBefore,
        after: h.mmrAfter,
        delta: h.delta,
        reason: h.reason,
        at: h.createdAt,
      })),
    };
  }

  /** 라이엇 API로 가져온 회원 정보 (레벨, 솔로·자유 랭크, 숙련도, 최근 경기, 지금 게임 중) */
  @Get('members/:id/riot')
  async riotProfile(@Param('id') id: string) {
    const u = await this.prisma.user.findUnique({ where: { id: BigInt(id) } });
    if (!u || u.status === 'PENDING' || u.status === 'REJECTED') throw new NotFoundException('회원을 찾을 수 없어요');
    if (!this.riot.enabled) return { available: false, reason: '라이엇 API 키가 설정되지 않았어요' };
    if (!u.riotPuuid) return { available: false, reason: '라이엇 계정이 아직 연결되지 않았어요. 관리자가 티어를 다시 조회하면 연결돼요' };
    const prof: any = await this.riot.memberProfile(u.riotPuuid);
    // 프로필을 볼 때 아이콘이 바뀌었으면 같이 저장 (회원 목록 아이콘)
    const iconId = prof?.summoner?.profileIconId;
    if (iconId != null && iconId !== u.profileIconId) await this.prisma.user.update({ where: { id: u.id }, data: { profileIconId: iconId } }).catch(() => null);
    return { available: true, ...prof };
  }
}
