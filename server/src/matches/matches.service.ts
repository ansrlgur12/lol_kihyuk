import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Match, MatchParticipant, Position, User } from '@prisma/client';
import { proposeTeams } from '../domain/balance';
import { LANES } from '../domain/positions';
import { PrismaService } from '../prisma/prisma.service';
import { DdragonService } from '../riot/ddragon.service';
import { RiotService } from '../riot/riot.service';
import { TournamentService } from '../riot/tournament.service';
import type { CreateMatchDto, SlotDto } from './matches.dto';

export const MAX_PLAYERS = 10;
type MatchWithParts = Match & { participants: (MatchParticipant & { user: User })[]; createdBy: User };

@Injectable()
export class MatchesService {
  private readonly log = new Logger('Matches');
  constructor(
    private readonly prisma: PrismaService,
    private readonly tournament: TournamentService,
    private readonly riot: RiotService,
    private readonly dd: DdragonService,
  ) {}

  async load(id: string): Promise<MatchWithParts> {
    const m = await this.prisma.match.findUnique({
      where: { id: BigInt(id) },
      include: { participants: { include: { user: true }, orderBy: { joinedAt: 'asc' } }, createdBy: true },
    });
    if (!m) throw new NotFoundException('내전을 찾을 수 없어요');
    return m;
  }

  canManage(m: Match, user: User) {
    return user.role === 'ADMIN' || m.createdById === user.id;
  }
  private assertManage(m: Match, user: User) {
    if (!this.canManage(m, user)) throw new ForbiddenException('내전을 만든 회원이나 관리자만 할 수 있어요');
  }

  async list(status?: string) {
    const where = status && ['OPEN', 'LOCKED', 'COMPLETED', 'CANCELED'].includes(status) ? { status: status as any } : {};
    const list = await this.prisma.match.findMany({
      where,
      orderBy: [{ scheduledAt: 'desc' }],
      take: 100,
      include: { createdBy: { select: { nickname: true } }, participants: { where: { entryStatus: { in: ['JOINED', 'WAITING'] } }, select: { entryStatus: true, userId: true } } },
    });
    return list.map((m) => ({
      id: m.id.toString(),
      title: m.title,
      scheduledAt: m.scheduledAt,
      status: m.status,
      winnerTeam: m.winnerTeam,
      createdBy: m.createdBy.nickname,
      joined: m.participants.filter((p) => p.entryStatus === 'JOINED').length,
      waiting: m.participants.filter((p) => p.entryStatus === 'WAITING').length,
      blueMmrSum: m.blueMmrSum,
      redMmrSum: m.redMmrSum,
      resultReady: !!m.resultReadyAt,
    }));
  }

  async create(dto: CreateMatchDto, user: User) {
    const when = new Date(dto.scheduledAt);
    if (isNaN(when.getTime())) throw new BadRequestException('경기 일시가 올바르지 않아요');
    const m = await this.prisma.match.create({
      data: { title: dto.title.trim(), scheduledAt: when, memo: dto.memo?.trim() || null, pickType: dto.pickType || 'TOURNAMENT_DRAFT', createdById: user.id },
    });
    return { id: m.id.toString() };
  }

  async detail(id: string, viewer: User) {
    const m = await this.load(id);
    const active = m.participants.filter((p) => p.entryStatus !== 'CANCELED');
    const me = m.participants.find((p) => p.userId === viewer.id);
    const part = async (p: MatchWithParts['participants'][number]) => ({
      userId: p.userId.toString(),
      nickname: p.user.nickname,
      riotId: `${p.user.riotGameName}#${p.user.riotTagLine}`,
      hasPuuid: !!p.user.riotPuuid,
      soloTier: p.user.soloTier,
      soloRank: p.user.soloRank,
      mmr: m.status === 'OPEN' ? p.user.mmr : p.mmrBefore ?? p.user.mmr,
      currentMmr: p.user.mmr,
      games: p.user.games,
      mainPosition: m.status === 'OPEN' ? p.user.mainPosition : p.mainPositionAtLock ?? p.user.mainPosition,
      subPosition: m.status === 'OPEN' ? p.user.subPosition : p.subPositionAtLock ?? p.user.subPosition,
      entryStatus: p.entryStatus,
      joinedAt: p.joinedAt,
      team: p.team,
      position: p.position,
      result: p.result,
      mmrDelta: p.mmrDelta,
      champion: p.championKey ? await this.dd.champion(p.championKey) : null,
      riotPosition: p.riotPosition,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
    });
    const joined = await Promise.all(active.filter((p) => p.entryStatus === 'JOINED').map(part));
    const waiting = await Promise.all(active.filter((p) => p.entryStatus === 'WAITING').map(part));
    const isParticipant = me?.entryStatus === 'JOINED';
    const manage = this.canManage(m, viewer);
    return {
      id: m.id.toString(),
      title: m.title,
      scheduledAt: m.scheduledAt,
      status: m.status,
      memo: m.memo,
      pickType: m.pickType,
      winnerTeam: m.winnerTeam,
      blueMmrSum: m.blueMmrSum,
      redMmrSum: m.redMmrSum,
      createdBy: { id: m.createdById.toString(), nickname: m.createdBy.nickname },
      lockedAt: m.lockedAt,
      completedAt: m.completedAt,
      riotMatchId: m.riotMatchId,
      resultReadyAt: m.resultReadyAt,
      tournamentCode: isParticipant || manage ? m.tournamentCode : m.tournamentCode ? '참가자에게만 보여요' : null,
      joined,
      waiting,
      me: me ? { entryStatus: me.entryStatus } : null,
      permissions: {
        canManage: manage,
        isAdmin: viewer.role === 'ADMIN',
        canJoin: m.status === 'OPEN' && (!me || me.entryStatus === 'CANCELED'),
        canLeave: m.status === 'OPEN' && !!me && me.entryStatus !== 'CANCELED',
      },
      tournament: {
        mode: this.tournament.mode,
        canIssueCodes: this.tournament.canIssueCodes,
        canFetchResults: this.tournament.canFetchResults,
      },
    };
  }

  // ---------- 참가 신청 (선착순 10명, 넘으면 대기) ----------
  async join(id: string, user: User) {
    return this.prisma.$transaction(async (tx) => {
      // 같은 내전에 동시에 신청이 몰려도 순서가 꼬이지 않게 행을 잠근다
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${BigInt(id)} FOR UPDATE`;
      const m = await tx.match.findUnique({ where: { id: BigInt(id) } });
      if (!m) throw new NotFoundException('내전을 찾을 수 없어요');
      if (m.status !== 'OPEN') throw new BadRequestException('참가 신청을 받는 내전이 아니에요');
      const existing = await tx.matchParticipant.findUnique({ where: { matchId_userId: { matchId: m.id, userId: user.id } } });
      if (existing && existing.entryStatus !== 'CANCELED') throw new BadRequestException('이미 신청했어요');
      const joined = await tx.matchParticipant.count({ where: { matchId: m.id, entryStatus: 'JOINED' } });
      const entryStatus = joined < MAX_PLAYERS ? 'JOINED' : 'WAITING';
      const data = { entryStatus, joinedAt: new Date(), team: null, position: null } as const;
      if (existing) await tx.matchParticipant.update({ where: { id: existing.id }, data });
      else await tx.matchParticipant.create({ data: { ...data, matchId: m.id, userId: user.id } });
      return { entryStatus };
    });
  }

  async leave(id: string, user: User) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${BigInt(id)} FOR UPDATE`;
      const m = await tx.match.findUnique({ where: { id: BigInt(id) } });
      if (!m) throw new NotFoundException('내전을 찾을 수 없어요');
      if (m.status !== 'OPEN') throw new BadRequestException('팀이 확정된 뒤에는 취소할 수 없어요. 만든 회원이나 관리자에게 팀 확정을 풀어 달라고 해 주세요');
      const p = await tx.matchParticipant.findUnique({ where: { matchId_userId: { matchId: m.id, userId: user.id } } });
      if (!p || p.entryStatus === 'CANCELED') throw new BadRequestException('신청하지 않은 내전이에요');
      await tx.matchParticipant.update({ where: { id: p.id }, data: { entryStatus: 'CANCELED', team: null, position: null } });
      let promoted: string | null = null;
      if (p.entryStatus === 'JOINED') {
        const next = await tx.matchParticipant.findFirst({ where: { matchId: m.id, entryStatus: 'WAITING' }, orderBy: { joinedAt: 'asc' }, include: { user: true } });
        if (next) {
          await tx.matchParticipant.update({ where: { id: next.id }, data: { entryStatus: 'JOINED' } });
          promoted = next.user.nickname;
        }
        // 명단이 바뀌었으니 짜 두던 팀은 지운다
        await tx.matchParticipant.updateMany({ where: { matchId: m.id }, data: { team: null, position: null } });
      }
      return { ok: true, promoted };
    });
  }

  /** 관리자·만든 회원이 대기자나 참가자를 빼는 경우 */
  async kick(id: string, targetUserId: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    const target = m.participants.find((p) => p.userId.toString() === targetUserId);
    if (!target) throw new NotFoundException('참가자가 아니에요');
    return this.leave(id, target.user);
  }

  // ---------- 팀 구성 ----------
  async balance(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.status !== 'OPEN') throw new BadRequestException('참가 신청 중인 내전만 팀을 나눌 수 있어요');
    const joined = m.participants.filter((p) => p.entryStatus === 'JOINED');
    if (joined.length !== MAX_PLAYERS) throw new BadRequestException(`참가자가 10명이어야 해요 (지금 ${joined.length}명)`);
    const proposals = proposeTeams(
      joined.map((p) => ({
        userId: p.userId.toString(),
        nickname: p.user.nickname,
        mmr: p.user.mmr,
        mainPosition: p.user.mainPosition,
        subPosition: p.user.subPosition,
      })),
      3,
    );
    const games = new Map(joined.map((p) => [p.userId.toString(), p.user.games]));
    return proposals.map((pr) => ({
      ...pr,
      blue: pr.blue.map((s) => ({ ...s, games: games.get(s.userId) ?? 0 })),
      red: pr.red.map((s) => ({ ...s, games: games.get(s.userId) ?? 0 })),
    }));
  }

  private validateSlots(m: MatchWithParts, slots: SlotDto[]) {
    const joined = m.participants.filter((p) => p.entryStatus === 'JOINED');
    if (joined.length !== MAX_PLAYERS) throw new BadRequestException(`참가자가 10명이어야 해요 (지금 ${joined.length}명)`);
    const joinedIds = new Set(joined.map((p) => p.userId.toString()));
    const ids = new Set(slots.map((s) => s.userId));
    if (ids.size !== MAX_PLAYERS || [...ids].some((i) => !joinedIds.has(i))) throw new BadRequestException('참가자 10명을 한 번씩 배치해 주세요');
    for (const team of ['BLUE', 'RED'] as const) {
      const t = slots.filter((s) => s.team === team);
      if (t.length !== 5) throw new BadRequestException('양 팀 5명씩 배치해 주세요');
      if (new Set(t.map((s) => s.position)).size !== 5) throw new BadRequestException('한 팀 안에 다섯 포지션을 한 명씩 배치해 주세요');
    }
    return joined;
  }

  /** 짜는 중인 팀 저장 (확정 전, 화면에서 맞바꾸기 결과) */
  async saveTeams(id: string, slots: SlotDto[], user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.status !== 'OPEN') throw new BadRequestException('참가 신청 중인 내전만 팀을 바꿀 수 있어요');
    this.validateSlots(m, slots);
    await this.prisma.$transaction(
      slots.map((s) =>
        this.prisma.matchParticipant.update({
          where: { matchId_userId: { matchId: m.id, userId: BigInt(s.userId) } },
          data: { team: s.team, position: s.position as Position },
        }),
      ),
    );
    return this.detail(id, user);
  }

  /** 팀 확정: 그 시점의 내전MMR과 주·부 포지션을 저장하고 대회 코드를 발급한다. */
  async lock(id: string, slots: SlotDto[] | undefined, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.status !== 'OPEN') throw new BadRequestException('참가 신청 중인 내전만 확정할 수 있어요');
    const joined = m.participants.filter((p) => p.entryStatus === 'JOINED');
    const finalSlots: SlotDto[] =
      slots && slots.length
        ? slots
        : joined.map((p) => ({ userId: p.userId.toString(), team: p.team as any, position: p.position as any }));
    if (finalSlots.some((s) => !s.team || !s.position)) throw new BadRequestException('먼저 팀을 나눠 주세요');
    this.validateSlots(m, finalSlots);

    const byId = new Map(joined.map((p) => [p.userId.toString(), p]));
    const sum = (team: string) => finalSlots.filter((s) => s.team === team).reduce((acc, s) => acc + byId.get(s.userId)!.user.mmr, 0);

    await this.prisma.$transaction(async (tx) => {
      const res = await tx.match.updateMany({
        where: { id: m.id, status: 'OPEN' },
        data: { status: 'LOCKED', lockedAt: new Date(), blueMmrSum: sum('BLUE'), redMmrSum: sum('RED'), tournamentCode: null, tournamentId: null, resultReadyAt: null },
      });
      if (res.count !== 1) throw new BadRequestException('다른 사람이 먼저 확정했어요. 새로고침해 주세요');
      for (const s of finalSlots) {
        const p = byId.get(s.userId)!;
        await tx.matchParticipant.update({
          where: { id: p.id },
          data: {
            team: s.team,
            position: s.position as Position,
            mmrBefore: p.user.mmr,
            mainPositionAtLock: p.user.mainPosition,
            subPositionAtLock: p.user.subPosition,
          },
        });
      }
    });

    let codeError: string | null = null;
    if (this.tournament.canIssueCodes) {
      codeError = await this.issueCode(m.id.toString()).then(
        () => null,
        (e) => this.riot.describe(e) || (e as Error).message,
      );
    }
    return { ...(await this.detail(id, user)), codeError };
  }

  async issueCode(id: string) {
    const m = await this.load(id);
    if (m.status !== 'LOCKED') throw new BadRequestException('팀이 확정된 내전만 코드를 만들 수 있어요');
    const players = m.participants.filter((p) => p.entryStatus === 'JOINED');
    const missing = players.filter((p) => !p.user.riotPuuid).map((p) => p.user.nickname);
    if (missing.length) throw new BadRequestException(`라이엇 계정이 연결되지 않은 참가자가 있어요: ${missing.join(', ')}`);
    const { tournamentId, code } = await this.tournament.createCode({
      matchId: m.id.toString(),
      scheduledAt: m.scheduledAt,
      puuids: players.map((p) => p.user.riotPuuid!),
      pickType: m.pickType,
    });
    await this.prisma.match.update({ where: { id: m.id }, data: { tournamentId, tournamentCode: code } });
    return code;
  }

  async reissueCode(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    try {
      await this.issueCode(id);
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      throw new BadRequestException(`대회 코드를 만들지 못했어요: ${this.riot.describe(e)}`);
    }
    return this.detail(id, user);
  }

  async unlock(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.status !== 'LOCKED') throw new BadRequestException('팀이 확정된 내전만 풀 수 있어요');
    if (m.resultReadyAt) throw new BadRequestException('이미 경기 결과가 도착한 내전이에요. 관리자가 결과를 반영해 주세요');
    await this.prisma.$transaction([
      this.prisma.match.update({ where: { id: m.id }, data: { status: 'OPEN', lockedAt: null, tournamentCode: null, tournamentId: null } }),
      this.prisma.matchParticipant.updateMany({ where: { matchId: m.id }, data: { mmrBefore: null, mainPositionAtLock: null, subPositionAtLock: null } }),
    ]);
    return this.detail(id, user);
  }

  async cancel(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.status === 'COMPLETED' || m.status === 'CANCELED') throw new BadRequestException('이미 끝났거나 취소된 내전이에요');
    await this.prisma.match.update({ where: { id: m.id }, data: { status: 'CANCELED' } });
    return { ok: true };
  }

  /** 라이엇 대회 콜백: 경기가 끝나면 shortCode로 알려 준다. 결과 반영은 관리자가 새로고침 버튼으로 한다. */
  async markResultReady(shortCode: string) {
    const res = await this.prisma.match.updateMany({ where: { tournamentCode: shortCode, status: 'LOCKED' }, data: { resultReadyAt: new Date() } });
    return res.count;
  }

  /** match-v5 전체 기록 (경기 상세 화면) */
  async riotDetail(id: string) {
    const m = await this.load(id);
    if (!m.riotMatchId) return { available: false, reason: '라이엇 경기 기록이 연결되지 않은 내전이에요' };
    const match = await this.riot.match(m.riotMatchId).catch((e) => {
      throw new BadRequestException(this.riot.describe(e));
    });
    if (!match) return { available: false, reason: '라이엇에서 경기 기록을 아직 찾지 못했어요' };
    const desc = await this.riot.describeMatch(match);
    const byPuuid = new Map(m.participants.filter((p) => p.user.riotPuuid).map((p) => [p.user.riotPuuid!, p]));
    return {
      available: true,
      ...desc,
      players: desc!.players.map((pl: any) => {
        const member = byPuuid.get(pl.puuid);
        const { puuid, ...rest } = pl;
        return { ...rest, memberId: member?.userId.toString() ?? null, nickname: member?.user.nickname ?? null };
      }),
    };
  }

  /** 내전 한 경기에서 회원 한 명의 빌드 상세 (아이템 순서, 스킬트리, 룬) */
  async build(id: string, userId: string) {
    const m = await this.load(id);
    const p = m.participants.find((x) => x.userId.toString() === userId && x.entryStatus === 'JOINED');
    if (!p) throw new NotFoundException('이 내전 참가자가 아니에요');
    if (!m.riotMatchId) return { available: false, reason: '대회 코드로 결과를 가져온 경기만 빌드를 볼 수 있어요' };
    if (!p.user.riotPuuid) return { available: false, reason: '라이엇 계정이 연결되지 않은 회원이에요' };
    try {
      const [match, timeline] = await Promise.all([this.riot.match(m.riotMatchId), this.riot.timeline(m.riotMatchId).catch(() => null)]);
      if (!match) return { available: false, reason: '라이엇에서 경기 기록을 아직 찾지 못했어요' };
      const b = await this.riot.buildFor(match, timeline, p.user.riotPuuid);
      if (!b) return { available: false, reason: '경기 기록에서 이 회원을 찾지 못했어요' };
      return { available: true, matchId: m.id.toString(), title: m.title, scheduledAt: m.scheduledAt, riotId: p.user.nickname, mmrDelta: p.mmrDelta, ...b };
    } catch (e) {
      return { available: false, reason: this.riot.describe(e) };
    }
  }

  static lanes = LANES;
}
