import { DiscordService, kstText } from '../discord/discord.service';
import { swapSides } from './sides';
import { PushService } from '../push/push.service';
import { riotIdKey, type ReplayInfo } from '../domain/replay';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Match, MatchParticipant, Position, Prisma, User } from '@prisma/client';
import { bestAssignment } from '../domain/balance';
import { initialMmrOfUser } from '../domain/mmr';
import { LANES, type PositionValue } from '../domain/positions';
import { capacitiesOf, draftOrder, draftTurn, proposeMultiTeams, roundLabel, roundsOf, TEAM_SIZE, teamCount, type TeamPlayer } from '../domain/teams';
import { PrismaService } from '../prisma/prisma.service';
import { adminLog } from '../common/admin-log';
import { DdragonService, profileIconUrl } from '../riot/ddragon.service';
import { RiotService } from '../riot/riot.service';
import { TournamentService } from '../riot/tournament.service';
import type { CreateMatchDto, SlotDto, UpdateMatchDto } from './matches.dto';
import { seriesTitle, titleSelect } from './sides';

type MatchWithParts = Match & {
  participants: (MatchParticipant & { user: User })[];
  createdBy: User;
  parent: Match | null;
  games: Match[];
};

/** 티어 점수: 현재 티어 60% + 최고 티어 40%. 둘 다 없으면 내전레이팅을 그대로 쓴다 */
export function tierScoreOf(u: User) {
  return u.soloTier || u.peakTier ? initialMmrOfUser(u) : u.mmr;
}
const teamColor = (teamNo: number) => (teamNo % 2 === 1 ? 'BLUE' : 'RED');

@Injectable()
export class MatchesService {
  private readonly log = new Logger('Matches');
  constructor(
    private readonly prisma: PrismaService,
    private readonly tournament: TournamentService,
    private readonly riot: RiotService,
    private readonly dd: DdragonService,
    private readonly discord: DiscordService,
    private readonly push: PushService,
  ) {}

  async load(id: string): Promise<MatchWithParts> {
    const m = await this.prisma.match.findUnique({
      where: { id: BigInt(id) },
      include: {
        participants: { include: { user: true }, orderBy: { joinedAt: 'asc' } },
        createdBy: true,
        parent: true,
        games: { orderBy: [{ round: 'asc' }, { gameNo: 'asc' }] },
      },
    });
    if (!m) throw new NotFoundException('내전을 찾을 수 없어요');
    return m;
  }

  /** 3판 2선(10명 내전 + 2·3경기): 1경기는 방 자체. 경기가 하나뿐이면 null */
  private async seriesOf(m: MatchWithParts) {
    // 1경기 = 10명 내전 방 또는 20·30명 방의 경기 하나, 2·3경기 = 그 아래 경기
    const isChild = (x: { parent?: { kind: string; capacity: number } | null }) => !!x.parent && x.parent.kind === 'SCRIM' && x.parent.capacity <= 10;
    const single = (x: { kind: string; capacity: number; parent?: { kind: string; capacity: number } | null }) => x.kind === 'SCRIM' && x.capacity <= 10 && !isChild(x);
    let room: { id: bigint; status: string; winnerTeam: string | null } | null = null;
    let games: { id: bigint; gameNo: number | null; status: string; winnerTeam: string | null }[] = [];
    if (single(m)) {
      room = m;
      games = m.games;
    } else if (m.parent && isChild(m)) {
      room = m.parent;
      games = await this.prisma.match.findMany({ where: { parentId: m.parent.id }, orderBy: { gameNo: 'asc' }, select: { id: true, gameNo: true, status: true, winnerTeam: true } });
    }
    if (!room || !games.some((g) => g.status === 'COMPLETED')) return null;
    return [
      { id: room.id.toString(), gameNo: 1, winnerTeam: room.winnerTeam },
      ...games.filter((g) => g.status === 'COMPLETED').map((g) => ({ id: g.id.toString(), gameNo: g.gameNo, winnerTeam: g.winnerTeam })),
    ];
  }

  /** 경기 여러 판으로 나뉘는 방(20·30명)인지 */
  private isMultiRoom(m: Match) {
    return !m.parentId && (m.kind === 'TOURNAMENT' || m.capacity > 10);
  }

  /** 경기 이름: 내전은 "제목 1경기", 토너먼트는 "제목 8강 1경기"·"제목 결승" */
  gameTitle(title: string, kind: string, capacity: number, round: number | null, gameNo: number | null) {
    if (kind !== 'TOURNAMENT') return `${title} ${gameNo}경기`;
    const label = roundLabel(teamCount(capacity), round ?? 1);
    return label === '결승' ? `${title} 결승` : `${title} ${label} ${gameNo}경기`;
  }

  /** 릴레이 뽑기 진행 상황 */
  private draftState(m: MatchWithParts) {
    const n = teamCount(m.capacity);
    const joined = m.participants.filter((p) => p.entryStatus === 'JOINED');
    const captains = joined.filter((p) => p.isCaptain).sort((a, b) => (a.teamNo ?? 99) - (b.teamNo ?? 99));
    const picksMade = joined.filter((p) => (p.pickNo ?? 0) > 0).length;
    const turn = m.status === 'DRAFTING' ? draftTurn(n, picksMade) : null;
    let picker: (typeof joined)[number] | null = null;
    if (turn) {
      const team = joined.filter((p) => p.teamNo === turn.teamNo);
      picker = team.sort((a, b) => (b.pickNo ?? 0) - (a.pickNo ?? 0))[0] ?? null;
    }
    return { n, joined, captains, picksMade, total: n * (TEAM_SIZE - 1), turn, picker, done: m.status === 'DRAFTING' && !turn };
  }

  canManage(m: Match, user: User) {
    return user.role === 'ADMIN' || m.createdById === user.id;
  }
  /** 5인 모집 방은 팀 나누기·결과가 없다 */
  private assertNotParty(m: Match) {
    if (m.kind === 'PARTY') throw new BadRequestException('5인 모집 방은 팀을 나누지 않아요');
  }
  private assertManage(m: Match, user: User) {
    if (!this.canManage(m, user)) throw new ForbiddenException('내전을 만든 회원이나 관리자만 할 수 있어요');
  }

  async list(status?: string, kind?: string) {
    const where: any = { parentId: null, kind: kind === 'TOURNAMENT' ? 'TOURNAMENT' : { in: ['SCRIM', 'PARTY'] } };
    if (status === 'OPEN') where.status = { in: ['OPEN', 'DRAFTING'] };
    else if (status && ['LOCKED', 'COMPLETED', 'CANCELED'].includes(status)) where.status = status;
    const list = await this.prisma.match.findMany({
      where,
      orderBy: [{ scheduledAt: 'desc' }],
      take: 100,
      include: {
        createdBy: { select: { nickname: true } },
        participants: { where: { entryStatus: { in: ['JOINED', 'WAITING'] } }, select: { entryStatus: true, userId: true } },
        games: { select: { status: true, resultReadyAt: true } },
      },
    });
    return list.map((m) => ({
      id: m.id.toString(),
      title: m.title,
      scheduledAt: m.scheduledAt,
      startWhenFull: m.startWhenFull,
      status: m.status,
      winnerTeam: m.winnerTeam,
      createdBy: m.createdBy.nickname,
      createdById: m.createdById.toString(),
      hasResult: m.kind !== 'PARTY' && (m.status === 'COMPLETED' || m.games.some((g) => g.status === 'COMPLETED')),
      joined: m.participants.filter((p) => p.entryStatus === 'JOINED').length,
      waiting: m.participants.filter((p) => p.entryStatus === 'WAITING').length,
      blueMmrSum: m.blueMmrSum,
      redMmrSum: m.redMmrSum,
      resultReady: !!m.resultReadyAt || m.games.some((g) => g.status === 'LOCKED' && g.resultReadyAt),
      capacity: m.capacity,
      teamMode: m.teamMode,
      mapType: m.mapType,
      kind: m.kind,
      teamCount: teamCount(m.capacity),
      gamesTotal: m.kind === 'TOURNAMENT' ? Math.max(teamCount(m.capacity) - 1, 1) : m.games.length,
      gamesDone: m.games.filter((g) => g.status === 'COMPLETED').length,
    }));
  }

  /** 전적 탭: 결과가 난 경기(한 경기 단위) 최신순 20개씩. 팀별 챔피언(회원·게스트 모두) */
  async results(page: number, map?: string) {
    const where: any = { status: 'COMPLETED', winnerTeam: { not: null } };
    if (map === 'SUMMONERS_RIFT' || map === 'HOWLING_ABYSS') where.mapType = map;
    const size = 20;
    const [total, rows] = await Promise.all([
      this.prisma.match.count({ where }),
      this.prisma.match.findMany({
        where,
        orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * size,
        take: size,
        select: {
          id: true,
          ...titleSelect,
          completedAt: true,
          scheduledAt: true,
          mapType: true,
          winnerTeam: true,
          replayHash: true,
          riotMatchId: true,
          parent: { select: { id: true, title: true, kind: true, capacity: true } },
          participants: { where: { result: { not: null } }, select: { team: true, position: true, riotPosition: true, championKey: true, userId: true, kills: true, deaths: true, assists: true, user: { select: { nickname: true } } } },
          // 나중에 가입해 회원 전적에 붙은 게스트 기록은 회원 쪽에 이미 있으니 빼고 센다
          guestPlays: { where: { claimedById: null }, select: { team: true, riotPosition: true, championKey: true, gameName: true, tagLine: true, kills: true, deaths: true, assists: true } },
        },
      }),
    ]);
    const order = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'];
    const items = await Promise.all(
      rows.map(async (m) => {
        const players = [
          ...m.participants.map((p) => ({ team: p.team, position: (p.riotPosition || p.position) as string | null, championKey: p.championKey, name: p.user.nickname, memberId: p.userId.toString(), guest: false, k: p.kills, d: p.deaths, a: p.assists })),
          ...m.guestPlays.map((g) => ({ team: g.team, position: g.riotPosition, championKey: g.championKey, name: g.gameName ? `${g.gameName}#${g.tagLine ?? ''}` : '게스트', memberId: null, guest: true, k: g.kills, d: g.deaths, a: g.assists })),
        ];
        const side = async (t: string) =>
          Promise.all(
            players
              .filter((p) => p.team === t)
              .sort((a, b) => order.indexOf(a.position || '') - order.indexOf(b.position || ''))
              .map(async (p) => ({ name: p.name, memberId: p.memberId, guest: p.guest, kills: p.k, deaths: p.d, assists: p.a, champion: p.championKey ? await this.dd.champion(p.championKey) : null })),
          );
        return {
          id: m.id.toString(),
          title: seriesTitle(m),
          parentTitle: m.parent?.title ?? null,
          playedAt: m.completedAt ?? m.scheduledAt,
          mapType: m.mapType,
          kind: m.kind,
          winnerTeam: m.winnerTeam,
          hasRecord: !!m.replayHash || !!m.riotMatchId,
          blue: await side('BLUE'),
          red: await side('RED'),
        };
      }),
    );
    return { total, page, pages: Math.max(1, Math.ceil(total / size)), items };
  }

  async create(dto: CreateMatchDto, user: User) {
    const r: any = await this.createInner(dto, user);
    this.discord.recruitChanged(r.id);
    this.push.newRoom(r.id);
    return r;
  }

  private async createInner(dto: CreateMatchDto, user: User) {
    const asap = !!dto.startWhenFull;
    const when = asap ? new Date() : new Date(dto.scheduledAt ?? '');
    if (isNaN(when.getTime())) throw new BadRequestException('시작 일시를 정하거나 모바시를 골라 주세요');
    const kind = dto.kind === 'TOURNAMENT' || dto.kind === 'PARTY' ? dto.kind : 'SCRIM';
    if (kind === 'TOURNAMENT' && user.role !== 'ADMIN') throw new ForbiddenException('토너먼트는 관리자만 만들 수 있어요');
    const capacity = kind === 'PARTY' ? 5 : dto.capacity || (kind === 'TOURNAMENT' ? 20 : 10);
    if (!capacitiesOf(kind).includes(capacity)) throw new BadRequestException(kind === 'TOURNAMENT' ? '토너먼트는 4·8팀만 만들 수 있어요' : '내전은 10·20·30명만 만들 수 있어요');
    const mapType = dto.mapType || 'SUMMONERS_RIFT';
    const m = await this.prisma.match.create({
      data: {
        title: dto.title.trim(),
        scheduledAt: when,
        startWhenFull: asap,
        discordNotify: kind === 'TOURNAMENT' ? true : dto.discordNotify !== false,
        memo: dto.memo?.trim() || null,
        pickType: kind === 'PARTY' ? (mapType === 'HOWLING_ABYSS' ? 'ALL_RANDOM' : 'DRAFT_MODE') : dto.pickType || (mapType === 'HOWLING_ABYSS' ? 'ALL_RANDOM' : 'TOURNAMENT_DRAFT'),
        capacity,
        teamMode: dto.teamMode || 'AUTO',
        mapType,
        kind,
        createdById: user.id,
      },
    });
    return { id: m.id.toString() };
  }

  /** 방 설정 바꾸기. 인원·방식은 참가 신청 중에만 바꿀 수 있고, 바꾸면 짜 둔 팀은 지운다 */
  async update(id: string, dto: UpdateMatchDto, user: User) {
    const r: any = await this.updateInner(id, dto, user);
    this.discord.recruitChanged(id);
    return r;
  }

  private async updateInner(id: string, dto: UpdateMatchDto, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.parentId) throw new BadRequestException('경기 설정은 방에서 바꿔 주세요');
    if (m.status === 'COMPLETED' || m.status === 'CANCELED') throw new BadRequestException('끝났거나 취소된 내전이에요');
    const data: any = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.memo !== undefined) data.memo = dto.memo.trim() || null;
    if (dto.startWhenFull === true) {
      data.startWhenFull = true;
      if (!m.startWhenFull) data.scheduledAt = new Date();
    } else if (dto.startWhenFull === false) {
      data.startWhenFull = false;
      if (dto.scheduledAt === undefined) throw new BadRequestException('시작 일시를 정해 주세요');
    }
    if (dto.scheduledAt !== undefined && !data.startWhenFull) {
      const when = new Date(dto.scheduledAt);
      if (isNaN(when.getTime())) throw new BadRequestException('경기 일시가 올바르지 않아요');
      data.scheduledAt = when;
    }
    const structural = (dto.capacity !== undefined && dto.capacity !== m.capacity) || (dto.teamMode !== undefined && dto.teamMode !== m.teamMode) || (dto.pickType !== undefined && dto.pickType !== m.pickType) || (dto.mapType !== undefined && dto.mapType !== m.mapType);
    if (structural && m.status !== 'OPEN') throw new BadRequestException('인원·팀 방식·픽 방식은 참가 신청 중에만 바꿀 수 있어요');
    if (dto.capacity !== undefined && !capacitiesOf(m.kind).includes(dto.capacity)) throw new BadRequestException(m.kind === 'TOURNAMENT' ? '토너먼트는 4·8팀만 돼요' : '내전은 10·20·30명만 돼요');
    if (dto.capacity !== undefined) data.capacity = dto.capacity;
    if (dto.teamMode !== undefined) data.teamMode = dto.teamMode;
    if (dto.pickType !== undefined) data.pickType = dto.pickType;
    if (dto.mapType !== undefined) data.mapType = dto.mapType;
    if (m.kind === 'PARTY') {
      data.capacity = 5;
      data.teamMode = 'AUTO';
      data.pickType = (data.mapType ?? m.mapType) === 'HOWLING_ABYSS' ? 'ALL_RANDOM' : 'DRAFT_MODE';
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${m.id} FOR UPDATE`;
      await tx.match.update({ where: { id: m.id }, data });
      if (m.games.length && (data.title || data.scheduledAt)) {
        for (const g of m.games) {
          await tx.match.update({ where: { id: g.id }, data: { title: data.title ? this.gameTitle(data.title, m.kind, m.capacity, g.round, g.gameNo) : undefined, scheduledAt: data.scheduledAt } });
        }
      }
      if (structural) {
        // 팀은 처음부터 다시. 인원이 바뀌면 신청 순서대로 참가·대기를 다시 나눈다
        await tx.matchParticipant.updateMany({ where: { matchId: m.id }, data: { team: null, position: null, teamNo: null, pickNo: null, pickedById: null, isCaptain: false } });
        if (dto.capacity !== undefined) {
          const entries = m.participants.filter((p) => p.entryStatus !== 'CANCELED').sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
          for (const [i, p] of entries.entries()) {
            const entryStatus = i < dto.capacity ? 'JOINED' : 'WAITING';
            if (p.entryStatus !== entryStatus) await tx.matchParticipant.update({ where: { id: p.id }, data: { entryStatus } });
          }
        }
      }
    });
    // 시작 시간이 바뀌면 참가자·대기자에게 알림 (바꾼 사람 제외)
    const newAsap = data.startWhenFull ?? m.startWhenFull;
    const timeChanged = newAsap !== m.startWhenFull || (!newAsap && data.scheduledAt && data.scheduledAt.getTime() !== m.scheduledAt.getTime());
    if (timeChanged) {
      const when = newAsap ? '모바시 (모이면 바로 시작)' : kstText(data.scheduledAt ?? m.scheduledAt);
      const to = m.participants.filter((p) => (p.entryStatus === 'JOINED' || p.entryStatus === 'WAITING') && p.userId !== user.id).map((p) => p.userId);
      this.push.toUsers(to, { title: '내전 시간 변경', body: `${data.title ?? m.title} · ${when}`, url: `/matches/${m.id}`, tag: `match-time-${m.id}` });
      this.discord.scheduleChanged(m.id, when);
    }
    return this.detail(id, user);
  }

  /** 협곡 내전 승·패 (칼바람 제외) */
  private async riftRecord(userIds: bigint[]): Promise<Map<string, { wins: number; losses: number }>> {
    const out = new Map<string, { wins: number; losses: number }>();
    if (!userIds.length) return out;
    const rows = await this.prisma.matchParticipant.groupBy({
      by: ['userId', 'result'],
      where: { userId: { in: userIds }, result: { not: null }, match: { status: 'COMPLETED', mapType: 'SUMMONERS_RIFT' } },
      _count: { _all: true },
    });
    for (const r of rows) {
      const k = r.userId.toString();
      const v = out.get(k) ?? { wins: 0, losses: 0 };
      if (r.result === 'WIN') v.wins += r._count._all;
      else v.losses += r._count._all;
      out.set(k, v);
    }
    return out;
  }

  async detail(id: string, viewer: User) {
    const m = await this.load(id);
    const active = m.participants.filter((p) => p.entryStatus !== 'CANCELED');
    const me = m.participants.find((p) => p.userId === viewer.id);
    const rec = await this.riftRecord(m.participants.map((p) => p.userId));
    const part = async (p: MatchWithParts['participants'][number]) => ({
      userId: p.userId.toString(),
      nickname: p.user.nickname,
      riotId: `${p.user.riotGameName}#${p.user.riotTagLine}`,
      hasPuuid: !!p.user.riotPuuid,
      soloTier: p.user.soloTier,
      soloRank: p.user.soloRank,
      soloLp: p.user.soloLp,
      peakTier: p.user.peakTier,
      peakRank: p.user.peakRank,
      peakLp: p.user.peakLp,
      mmr: m.status === 'OPEN' ? p.user.mmr : p.mmrBefore ?? p.user.mmr,
      currentMmr: p.user.mmr,
      games: p.user.games,
      wins: rec.get(p.userId.toString())?.wins ?? 0,
      losses: rec.get(p.userId.toString())?.losses ?? 0,
      mainPosition: m.status === 'OPEN' ? p.user.mainPosition : p.mainPositionAtLock ?? p.user.mainPosition,
      subPosition: m.status === 'OPEN' ? p.user.subPosition : p.subPositionAtLock ?? p.user.subPosition,
      tierScore: tierScoreOf(p.user),
      profileIcon: profileIconUrl(p.user.profileIconId),
      entryStatus: p.entryStatus,
      joinedAt: p.joinedAt,
      team: p.team,
      teamNo: p.teamNo,
      isCaptain: p.isCaptain,
      pickNo: p.pickNo,
      pickedBy: p.pickedById ? m.participants.find((x) => x.userId === p.pickedById)?.user.nickname ?? null : null,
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
    const ds = m.teamMode === 'RELAY' ? this.draftState(m) : null;
    return {
      id: m.id.toString(),
      title: m.title,
      displayTitle: seriesTitle({ ...m, _count: { games: m.games.filter((g) => g.status === 'COMPLETED').length } }),
      scheduledAt: m.scheduledAt,
      startWhenFull: m.startWhenFull,
      guests: await Promise.all(
        (await this.prisma.guestPlay.findMany({ where: { matchId: m.id, claimedById: null }, orderBy: { id: 'asc' } })).map(async (g) => ({
          riotId: g.gameName ? `${g.gameName}#${g.tagLine ?? ''}` : g.riotKey,
          team: g.team,
          win: g.win,
          position: g.riotPosition,
          champion: g.championKey ? await this.dd.champion(g.championKey) : null,
          kills: g.kills,
          deaths: g.deaths,
          assists: g.assists,
        })),
      ),
      status: m.status,
      memo: m.memo,
      pickType: m.pickType,
      capacity: m.capacity,
      teamMode: m.teamMode,
      teamCount: teamCount(m.capacity),
      kind: m.kind,
      mapType: m.mapType,
      rounds: m.kind === 'TOURNAMENT' ? [...Array(roundsOf(teamCount(m.capacity)))].map((_, i) => roundLabel(teamCount(m.capacity), i + 1)) : null,
      parent: m.parent ? { id: m.parent.id.toString(), title: m.parent.title } : null,
      gameNo: m.gameNo,
      games: m.games.map((g) => ({
        id: g.id.toString(),
        gameNo: g.gameNo,
        title: g.title,
        status: g.status,
        winnerTeam: g.winnerTeam,
        blueMmrSum: g.blueMmrSum,
        redMmrSum: g.redMmrSum,
        resultReady: !!g.resultReadyAt,
        hasCode: !!g.tournamentCode,
        round: g.round,
        roundLabel: m.kind === 'TOURNAMENT' ? roundLabel(teamCount(m.capacity), g.round ?? 1) : null,
        teams: [g.blueTeamNo ?? (g.gameNo ?? 1) * 2 - 1, g.redTeamNo ?? (g.gameNo ?? 1) * 2],
        winnerTeamNo: g.winnerTeam ? (g.winnerTeam === 'BLUE' ? g.blueTeamNo : g.redTeamNo) : null,
        replay: !!g.replayUploadedAt,
      })),
      series: await this.seriesOf(m),
      seriesChild: !!m.parent && m.parent.kind === 'SCRIM' && m.parent.capacity <= 10,
      draft: ds
        ? {
            captains: ds.captains.map((p) => p.userId.toString()),
            picksMade: ds.picksMade,
            total: ds.total,
            done: ds.done,
            turn: ds.turn && ds.picker ? { ...ds.turn, pickerUserId: ds.picker.userId.toString(), pickerNickname: ds.picker.user.nickname } : null,
            canPick: !!ds.turn && !!ds.picker && manage,
            order: draftOrder(ds.n),
          }
        : null,
      winnerTeam: m.winnerTeam,
      blueMmrSum: m.blueMmrSum,
      redMmrSum: m.redMmrSum,
      createdBy: { id: m.createdById.toString(), nickname: m.createdBy.nickname },
      lockedAt: m.lockedAt,
      completedAt: m.completedAt,
      riotMatchId: m.riotMatchId,
      resultReadyAt: m.resultReadyAt,
      replayUploadedAt: m.replayUploadedAt,
      tournamentCode: isParticipant || manage ? m.tournamentCode : m.tournamentCode ? '참가자에게만 보여요' : null,
      joined,
      waiting,
      me: me ? { entryStatus: me.entryStatus } : null,
      permissions: {
        canManage: manage,
        canDelete: !m.parentId && (viewer.role === 'ADMIN' || (manage && (m.kind === 'PARTY' || (m.status !== 'COMPLETED' && !m.games.some((g) => g.status === 'COMPLETED'))))),
        isAdmin: viewer.role === 'ADMIN',
        canJoin: m.status === 'OPEN' && !m.parentId && (!me || me.entryStatus === 'CANCELED'),
        canLeave: m.status === 'OPEN' && !m.parentId && !!me && me.entryStatus !== 'CANCELED' && !this.cancelLocked(m, viewer),
        cancelLocked: this.cancelLocked(m, viewer),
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
    const r: any = await this.joinInner(id, user);
    this.discord.recruitChanged(id);
    return r;
  }

  /** 관리자가 멤버를 검색해 직접 넣기 (본인 신청과 같은 순서 규칙: 자리가 차면 대기) */
  async addMember(id: string, userId: string) {
    if (!/^\d+$/.test(userId)) throw new BadRequestException('멤버를 골라 주세요');
    const u = await this.prisma.user.findUnique({ where: { id: BigInt(userId) } });
    if (!u || u.status !== 'ACTIVE' || u.isBot) throw new BadRequestException('추가할 수 없는 멤버예요');
    const r: any = await this.joinInner(id, u, '이미 신청한 멤버예요');
    this.discord.recruitChanged(id);
    return { ...r, nickname: u.nickname };
  }

  private async joinInner(id: string, user: User, dupMsg = '이미 신청했어요') {
    return this.prisma.$transaction(async (tx) => {
      // 같은 내전에 동시에 신청이 몰려도 순서가 꼬이지 않게 행을 잠근다
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${BigInt(id)} FOR UPDATE`;
      const m = await tx.match.findUnique({ where: { id: BigInt(id) } });
      if (!m) throw new NotFoundException('내전을 찾을 수 없어요');
      if (m.status !== 'OPEN' || m.parentId) throw new BadRequestException('참가 신청을 받는 내전이 아니에요');
      const existing = await tx.matchParticipant.findUnique({ where: { matchId_userId: { matchId: m.id, userId: user.id } } });
      if (existing && existing.entryStatus !== 'CANCELED') throw new BadRequestException(dupMsg);
      const joined = await tx.matchParticipant.count({ where: { matchId: m.id, entryStatus: 'JOINED' } });
      const entryStatus = joined < m.capacity ? 'JOINED' : 'WAITING';
      const data = { entryStatus, joinedAt: new Date(), team: null, position: null, teamNo: null, pickNo: null, pickedById: null, isCaptain: false } as const;
      if (existing) await tx.matchParticipant.update({ where: { id: existing.id }, data });
      else await tx.matchParticipant.create({ data: { ...data, matchId: m.id, userId: user.id } });
      return { entryStatus };
    });
  }

  /** 시작 30분 전부터는 관리자 말고는 신청 취소 불가 (모바시 방은 시작 시간이 없어 제외) */
  private cancelLocked(m: { startWhenFull: boolean; scheduledAt: Date }, actor: User) {
    return actor.role !== 'ADMIN' && !m.startWhenFull && m.scheduledAt.getTime() - Date.now() <= 30 * 60_000;
  }

  async leave(id: string, user: User, actor: User = user) {
    const r: any = await this.leaveInner(id, user, actor);
    this.discord.recruitChanged(id);
    return r;
  }

  private async leaveInner(id: string, user: User, actor: User = user) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${BigInt(id)} FOR UPDATE`;
      const m = await tx.match.findUnique({ where: { id: BigInt(id) } });
      if (!m) throw new NotFoundException('내전을 찾을 수 없어요');
      if (m.status === 'DRAFTING') throw new BadRequestException('팀 뽑기 중에는 취소할 수 없어요. 방장에게 뽑기를 처음부터 다시 해 달라고 해 주세요');
      if (m.status !== 'OPEN') throw new BadRequestException('팀이 확정된 뒤에는 취소할 수 없어요. 만든 회원이나 관리자에게 팀 확정을 풀어 달라고 해 주세요');
      if (this.cancelLocked(m, actor)) throw new BadRequestException('시작 30분 전부터는 신청을 취소할 수 없어요');
      const p = await tx.matchParticipant.findUnique({ where: { matchId_userId: { matchId: m.id, userId: user.id } } });
      if (!p || p.entryStatus === 'CANCELED') throw new BadRequestException('신청하지 않은 내전이에요');
      await tx.matchParticipant.update({ where: { id: p.id }, data: { entryStatus: 'CANCELED', team: null, position: null, teamNo: null, pickNo: null, isCaptain: false } });
      let promoted: string | null = null;
      if (p.entryStatus === 'JOINED') {
        const next = await tx.matchParticipant.findFirst({ where: { matchId: m.id, entryStatus: 'WAITING' }, orderBy: { joinedAt: 'asc' }, include: { user: true } });
        if (next) {
          await tx.matchParticipant.update({ where: { id: next.id }, data: { entryStatus: 'JOINED' } });
          promoted = next.user.nickname;
        }
        // 명단이 바뀌었으니 짜 두던 팀은 지운다
        await tx.matchParticipant.updateMany({ where: { matchId: m.id }, data: { team: null, position: null, teamNo: null, pickNo: null, pickedById: null } });
        await tx.matchParticipant.updateMany({ where: { matchId: m.id, isCaptain: true }, data: { pickNo: 0 } });
      }
      return { ok: true, promoted };
    });
  }

  /** 관리자·만든 회원이 대기자나 참가자를 빼는 경우 */
  async kick(id: string, targetUserId: string, user: User) {
    const r: any = await this.kickInner(id, targetUserId, user);
    // 관리자가 남의 방에서 내보내면 활동 로그에 남긴다
    const m = await this.prisma.match.findUnique({ where: { id: BigInt(id) }, select: { title: true, createdById: true } });
    if (m && user.role === 'ADMIN' && m.createdById !== user.id) {
      const t = await this.prisma.user.findUnique({ where: { id: BigInt(targetUserId) }, select: { nickname: true } });
      await adminLog(this.prisma, user, '참가자 내보내기', `${m.title} · ${t?.nickname ?? targetUserId}`);
    }
    this.discord.recruitChanged(id);
    return r;
  }

  private async kickInner(id: string, targetUserId: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    const target = m.participants.find((p) => p.userId.toString() === targetUserId);
    if (!target) throw new NotFoundException('참가자가 아니에요');
    return this.leave(id, target.user, user);
  }

  // ---------- 팀 구성 ----------
  private toTeamPlayer(p: MatchWithParts['participants'][number], aram = false): TeamPlayer {
    return {
      userId: p.userId.toString(),
      nickname: p.user.nickname,
      mmr: p.user.mmr,
      tierScore: tierScoreOf(p.user),
      // 칼바람은 포지션이 없어 모두 '상관없음'으로 본다
      mainPosition: aram ? 'FILL' : (p.user.mainPosition as PositionValue),
      subPosition: aram ? 'FILL' : p.user.subPosition,
    };
  }

  private assertFull(m: MatchWithParts) {
    const joined = m.participants.filter((p) => p.entryStatus === 'JOINED');
    if (joined.length !== m.capacity) throw new BadRequestException(`참가자가 ${m.capacity}명이어야 해요 (지금 ${joined.length}명)`);
    return joined;
  }

  /** 자동 배정 추천 (레이팅·티어·포지션) */
  async balance(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    this.assertNotParty(m);
    if (m.status !== 'OPEN') throw new BadRequestException('참가 신청 중인 내전만 자동으로 팀을 나눌 수 있어요');
    const joined = this.assertFull(m);
    const n = teamCount(m.capacity);
    const proposals = proposeMultiTeams(joined.map((p) => this.toTeamPlayer(p, m.mapType === 'HOWLING_ABYSS')), n, 1, n >= 8 ? 60 : 150);
    const rec = await this.riftRecord(joined.map((p) => p.userId));
    return proposals.map((pr) => ({
      ...pr,
      teams: pr.teams.map((t) => ({ ...t, slots: t.slots.map((s) => ({ ...s, wins: rec.get(s.userId)?.wins ?? 0, losses: rec.get(s.userId)?.losses ?? 0 })) })),
    }));
  }

  private validateSlots(m: MatchWithParts, slots: SlotDto[]) {
    const joined = this.assertFull(m);
    const n = teamCount(m.capacity);
    const joinedIds = new Set(joined.map((p) => p.userId.toString()));
    const ids = new Set(slots.map((s) => s.userId));
    if (slots.length !== m.capacity || ids.size !== m.capacity || [...ids].some((i) => !joinedIds.has(i))) {
      throw new BadRequestException(`참가자 ${m.capacity}명을 한 번씩 배치해 주세요`);
    }
    for (let t = 1; t <= n; t++) {
      const team = slots.filter((s) => s.teamNo === t);
      if (team.length !== TEAM_SIZE) throw new BadRequestException('팀마다 5명씩 배치해 주세요');
      if (new Set(team.map((s) => s.position)).size !== TEAM_SIZE) throw new BadRequestException('한 팀 안에 다섯 포지션을 한 명씩 배치해 주세요');
    }
    if (slots.some((s) => s.teamNo < 1 || s.teamNo > n)) throw new BadRequestException('팀 번호가 올바르지 않아요');
    return joined;
  }

  private canEditTeams(m: MatchWithParts) {
    if (m.teamMode === 'RELAY') return m.status === 'DRAFTING' && this.draftState(m).done;
    return m.status === 'OPEN';
  }

  /** 짜는 중인 팀 저장 (확정 전, 화면에서 맞바꾸기 결과) */
  async saveTeams(id: string, slots: SlotDto[], user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    this.assertNotParty(m);
    if (!this.canEditTeams(m)) throw new BadRequestException(m.teamMode === 'RELAY' ? '팀 뽑기가 끝난 뒤에 자리를 바꿀 수 있어요' : '참가 신청 중인 내전만 팀을 바꿀 수 있어요');
    this.validateSlots(m, slots);
    await this.prisma.$transaction(
      slots.map((s) =>
        this.prisma.matchParticipant.update({
          where: { matchId_userId: { matchId: m.id, userId: BigInt(s.userId) } },
          data: { teamNo: s.teamNo, position: s.position as Position },
        }),
      ),
    );
    return this.detail(id, user);
  }

  // ---------- 릴레이 뽑기 ----------
  /** 팀장 정하기. 고른 순서대로 1팀, 2팀… */
  async setCaptains(id: string, userIds: string[], user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    this.assertNotParty(m);
    if (m.teamMode !== 'RELAY') throw new BadRequestException('릴레이 뽑기 방식에서만 팀장을 정해요');
    if (m.status !== 'OPEN') throw new BadRequestException('참가 신청 중일 때 팀장을 정할 수 있어요');
    const n = teamCount(m.capacity);
    const uniq = [...new Set(userIds)];
    if (uniq.length !== n) throw new BadRequestException(`팀장 ${n}명을 골라 주세요`);
    const joined = m.participants.filter((p) => p.entryStatus === 'JOINED');
    const joinedIds = new Set(joined.map((p) => p.userId.toString()));
    if (uniq.some((u) => !joinedIds.has(u))) throw new BadRequestException('참가자 중에서 팀장을 골라 주세요');
    await this.prisma.$transaction(async (tx) => {
      await tx.matchParticipant.updateMany({ where: { matchId: m.id }, data: { isCaptain: false, teamNo: null, pickNo: null, pickedById: null, position: null } });
      for (const [i, uid] of uniq.entries()) {
        await tx.matchParticipant.update({ where: { matchId_userId: { matchId: m.id, userId: BigInt(uid) } }, data: { isCaptain: true, teamNo: i + 1, pickNo: 0 } });
      }
    });
    return this.detail(id, user);
  }

  /** 뽑기 시작: 참가 신청을 닫는다 */
  async startDraft(id: string, user: User) {
    const r: any = await this.startDraftInner(id, user);
    this.discord.recruitChanged(id);
    return r;
  }

  private async startDraftInner(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    this.assertNotParty(m);
    if (m.teamMode !== 'RELAY') throw new BadRequestException('릴레이 뽑기 방식이 아니에요');
    if (m.status !== 'OPEN') throw new BadRequestException('참가 신청 중일 때 뽑기를 시작할 수 있어요');
    this.assertFull(m);
    const n = teamCount(m.capacity);
    const caps = m.participants.filter((p) => p.entryStatus === 'JOINED' && p.isCaptain && p.teamNo);
    if (caps.length !== n) throw new BadRequestException(`팀장 ${n}명을 먼저 정해 주세요`);
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.match.updateMany({ where: { id: m.id, status: 'OPEN' }, data: { status: 'DRAFTING' } });
      if (res.count !== 1) throw new BadRequestException('상태가 바뀌었어요. 새로고침해 주세요');
      await tx.matchParticipant.updateMany({ where: { matchId: m.id, isCaptain: false }, data: { teamNo: null, pickNo: null, pickedById: null, position: null } });
      await tx.matchParticipant.updateMany({ where: { matchId: m.id, entryStatus: 'WAITING' }, data: { isCaptain: false } });
    });
    return this.detail(id, user);
  }

  /** 한 명 뽑기. 차례인 사람이나 방장·관리자가 누른다. 마지막 한 명은 자동으로 들어간다 */
  async pick(id: string, targetUserId: string, user: User) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${BigInt(id)} FOR UPDATE`;
      const m = (await tx.match.findUnique({
        where: { id: BigInt(id) },
        include: { participants: { include: { user: true }, orderBy: { joinedAt: 'asc' } }, createdBy: true, parent: true, games: true },
      })) as MatchWithParts | null;
      if (!m) throw new NotFoundException('내전을 찾을 수 없어요');
      if (m.status !== 'DRAFTING') throw new BadRequestException('팀 뽑기 중이 아니에요');
      const ds = this.draftState(m);
      if (!ds.turn || !ds.picker) throw new BadRequestException('이미 다 뽑았어요');
      if (!this.canManage(m, user)) throw new ForbiddenException('뽑기는 방장이 해요');
      const target = ds.joined.find((p) => p.userId.toString() === targetUserId);
      if (!target) throw new BadRequestException('참가자가 아니에요');
      if (target.teamNo) throw new BadRequestException('이미 뽑힌 회원이에요');
      await tx.matchParticipant.update({ where: { id: target.id }, data: { teamNo: ds.turn.teamNo, pickNo: ds.picksMade + 1, pickedById: user.id } });

      const left = ds.joined.filter((p) => !p.teamNo && p.id !== target.id);
      const next = draftTurn(ds.n, ds.picksMade + 1);
      if (left.length === 1 && next) {
        await tx.matchParticipant.update({ where: { id: left[0].id }, data: { teamNo: next.teamNo, pickNo: ds.picksMade + 2, pickedById: null } });
      }
      if (left.length <= 1) {
        // 다 뽑혔으면 팀마다 포지션을 벌점이 가장 낮게 자동 배정 (방장이 바꿀 수 있음)
        const all = await tx.matchParticipant.findMany({ where: { matchId: m.id, entryStatus: 'JOINED' }, include: { user: true } });
        for (let t = 1; t <= ds.n; t++) {
          const team = all.filter((p) => p.teamNo === t);
          if (team.length !== TEAM_SIZE) continue;
          const a = bestAssignment(team.map((p) => this.toTeamPlayer(p as any)));
          for (const slot of a.slots) {
            await tx.matchParticipant.update({ where: { matchId_userId: { matchId: m.id, userId: BigInt(slot.userId) } }, data: { position: slot.position as Position } });
          }
        }
      }
    });
    return this.detail(id, user);
  }

  /** 마지막 뽑기 되돌리기 (자동으로 들어간 마지막 한 명도 함께) */
  async undoPick(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.status !== 'DRAFTING') throw new BadRequestException('팀 뽑기 중이 아니에요');
    const picked = m.participants.filter((p) => p.entryStatus === 'JOINED' && (p.pickNo ?? 0) > 0).sort((a, b) => (b.pickNo ?? 0) - (a.pickNo ?? 0));
    if (!picked.length) throw new BadRequestException('되돌릴 뽑기가 없어요');
    const undo = [picked[0]];
    if (picked[0].pickedById === null && picked[1]) undo.push(picked[1]);
    await this.prisma.$transaction([
      this.prisma.matchParticipant.updateMany({ where: { id: { in: undo.map((p) => p.id) } }, data: { teamNo: null, pickNo: null, pickedById: null } }),
      this.prisma.matchParticipant.updateMany({ where: { matchId: m.id }, data: { position: null } }),
    ]);
    return this.detail(id, user);
  }

  /** 뽑기를 처음부터 (팀장은 그대로, 참가 신청을 다시 연다) */
  /** 팀장 자리 섞기: 뽑기 전(팀장 저장 뒤, 또는 뽑기 시작 뒤 아직 아무도 안 뽑았을 때) 팀장들의 팀 번호를 무작위로 바꾼다 */
  async shuffleCaptains(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.teamMode !== 'RELAY') throw new BadRequestException('릴레이 뽑기 방식이 아니에요');
    if (m.status !== 'OPEN' && m.status !== 'DRAFTING') throw new BadRequestException('팀 뽑기 전에만 섞을 수 있어요');
    const joined = m.participants.filter((p) => p.entryStatus === 'JOINED');
    if (joined.some((p) => !p.isCaptain && p.teamNo)) throw new BadRequestException('이미 뽑기가 시작돼서 섞을 수 없어요');
    const caps = joined.filter((p) => p.isCaptain && p.teamNo).sort((a, b) => (a.teamNo as number) - (b.teamNo as number));
    const n = teamCount(m.capacity);
    if (caps.length !== n) throw new BadRequestException(`팀장 ${n}명을 먼저 정해 주세요`);
    const nos = caps.map((_, i) => i + 1);
    do {
      for (let i = nos.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [nos[i], nos[j]] = [nos[j], nos[i]];
      }
    } while (nos.every((no, i) => no === i + 1));
    await this.prisma.$transaction(
      caps.map((c, i) => this.prisma.matchParticipant.update({ where: { matchId_userId: { matchId: m.id, userId: c.userId } }, data: { teamNo: nos[i] } })),
    );
    return this.detail(id, user);
  }

  async resetDraft(id: string, user: User) {
    const r: any = await this.resetDraftInner(id, user);
    this.discord.recruitChanged(id);
    return r;
  }

  private async resetDraftInner(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.status !== 'DRAFTING') throw new BadRequestException('팀 뽑기 중이 아니에요');
    await this.prisma.$transaction([
      this.prisma.match.update({ where: { id: m.id }, data: { status: 'OPEN' } }),
      this.prisma.matchParticipant.updateMany({ where: { matchId: m.id, isCaptain: false }, data: { teamNo: null, pickNo: null, pickedById: null, position: null } }),
      this.prisma.matchParticipant.updateMany({ where: { matchId: m.id, isCaptain: true }, data: { position: null } }),
    ]);
    return this.detail(id, user);
  }

  // ---------- 팀 확정 ----------
  /** 팀 확정: 그 시점의 내전레이팅과 주·부 포지션을 저장하고 대회 코드를 발급한다. 20·30명 방은 경기마다 하위 내전을 만든다 */
  async lock(id: string, slots: SlotDto[] | undefined, user: User) {
    const r = await this.lockInner(id, slots, user);
    this.discord.recruitChanged(id);
    this.discord.teamsLocked(id);
    return r;
  }

  private async lockInner(id: string, slots: SlotDto[] | undefined, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    this.assertNotParty(m);
    if (m.parentId) throw new BadRequestException('팀 확정은 방에서 해 주세요');
    if (!this.canEditTeams(m)) throw new BadRequestException(m.teamMode === 'RELAY' ? '팀 뽑기가 끝나야 확정할 수 있어요' : '참가 신청 중인 내전만 확정할 수 있어요');
    const joined = this.assertFull(m);
    const finalSlots: SlotDto[] =
      slots && slots.length ? slots : joined.map((p) => ({ userId: p.userId.toString(), teamNo: p.teamNo as number, position: p.position as any }));
    if (finalSlots.some((s) => !s.teamNo || !s.position)) throw new BadRequestException('먼저 팀을 나눠 주세요');
    this.validateSlots(m, finalSlots);

    const byId = new Map(joined.map((p) => [p.userId.toString(), p]));
    const sum = (teamNo: number) => finalSlots.filter((s) => s.teamNo === teamNo).reduce((acc, s) => acc + byId.get(s.userId)!.user.mmr, 0);
    const n = teamCount(m.capacity);
    const fromStatus = m.status;
    const lockData = (p: (typeof joined)[number], s: SlotDto) => ({
      teamNo: s.teamNo,
      position: s.position as Position,
      mmrBefore: p.user.mmr,
      mainPositionAtLock: p.user.mainPosition,
      subPositionAtLock: p.user.subPosition,
    });

    const gameIds: bigint[] = [];
    await this.prisma.$transaction(async (tx) => {
      const multi = this.isMultiRoom(m);
      const res = await tx.match.updateMany({
        where: { id: m.id, status: fromStatus },
        data: multi
          ? { status: 'LOCKED', lockedAt: new Date() }
          : { status: 'LOCKED', lockedAt: new Date(), blueMmrSum: sum(1), redMmrSum: sum(2), tournamentCode: null, tournamentId: null, resultReadyAt: null },
      });
      if (res.count !== 1) throw new BadRequestException('다른 사람이 먼저 확정했어요. 새로고침해 주세요');
      for (const s of finalSlots) {
        const p = byId.get(s.userId)!;
        await tx.matchParticipant.update({ where: { id: p.id }, data: { ...lockData(p, s), team: multi ? null : teamColor(s.teamNo) } });
      }
      if (!multi) return;
      const tourney = m.kind === 'TOURNAMENT';
      for (let g = 1; g <= n / 2; g++) {
        const blueNo = g * 2 - 1;
        const redNo = g * 2;
        const game = await tx.match.create({
          data: {
            title: this.gameTitle(m.title, m.kind, m.capacity, 1, g),
            kind: m.kind,
            mapType: m.mapType,
            round: tourney ? 1 : null,
            blueTeamNo: blueNo,
            redTeamNo: redNo,
            scheduledAt: m.scheduledAt,
            pickType: m.pickType,
            createdById: m.createdById,
            capacity: 10,
            teamMode: m.teamMode,
            parentId: m.id,
            gameNo: g,
            discordNotify: m.discordNotify,
            status: 'LOCKED',
            lockedAt: new Date(),
            blueMmrSum: sum(blueNo),
            redMmrSum: sum(redNo),
          },
        });
        gameIds.push(game.id);
        for (const s of finalSlots.filter((x) => x.teamNo === blueNo || x.teamNo === redNo)) {
          const p = byId.get(s.userId)!;
          await tx.matchParticipant.create({
            data: {
              matchId: game.id,
              userId: p.userId,
              entryStatus: 'JOINED',
              joinedAt: p.joinedAt,
              team: teamColor(s.teamNo),
              isCaptain: p.isCaptain,
              pickNo: p.pickNo,
              pickedById: p.pickedById,
              ...lockData(p, s),
            },
          });
        }
      }
    });

    const errors: string[] = [];
    if (this.tournament.canIssueCodes) {
      const targets = gameIds.length ? gameIds.map(String) : [m.id.toString()];
      for (const [i, gid] of targets.entries()) {
        await this.issueCode(gid).catch((e) => errors.push(`${gameIds.length ? `${i + 1}경기: ` : ''}${this.riot.describe(e) || (e as Error).message}`));
      }
    }
    return { ...(await this.detail(id, user)), codeError: errors.length ? errors.join(' / ') : null };
  }

  /**
   * 경기 결과가 반영된 뒤 부르는 정리.
   * 내전 방: 경기가 모두 끝나면 방도 끝.
   * 토너먼트: 이긴 팀이 다음 라운드로 올라간다. 짝 경기도 끝났으면 다음 경기를 만들고, 결승이 끝나면 토너먼트도 끝.
   * 새로 만든 경기 id를 돌려준다 (대회 코드는 트랜잭션 밖에서 만든다).
   */
  async afterGameResult(tx: Prisma.TransactionClient, gameId: bigint): Promise<bigint | null> {
    const game = await tx.match.findUnique({ where: { id: gameId }, include: { parent: true } });
    if (!game?.parentId || !game.parent) return null;
    const parent = game.parent;
    const done = async () => tx.match.updateMany({ where: { id: parent.id, status: 'LOCKED' }, data: { status: 'COMPLETED', completedAt: new Date() } });
    if (parent.kind !== 'TOURNAMENT') {
      const left = await tx.match.count({ where: { parentId: parent.id, status: { notIn: ['COMPLETED', 'CANCELED'] } } });
      if (left === 0) await done();
      return null;
    }
    const n = teamCount(parent.capacity);
    const round = game.round ?? 1;
    if (round >= roundsOf(n)) {
      await done();
      return null;
    }
    const slot = game.gameNo ?? 1;
    const partnerSlot = slot % 2 === 1 ? slot + 1 : slot - 1;
    const pair = await tx.match.findMany({ where: { parentId: parent.id, round, gameNo: { in: [slot, partnerSlot] } } });
    if (pair.length !== 2 || pair.some((g) => g.status !== 'COMPLETED' || !g.winnerTeam)) return null;
    const nextSlot = Math.ceil(slot / 2);
    const exists = await tx.match.findFirst({ where: { parentId: parent.id, round: round + 1, gameNo: nextSlot } });
    if (exists) return null;
    const winnerOf = (g: Match) => (g.winnerTeam === 'BLUE' ? g.blueTeamNo : g.redTeamNo) as number;
    const blueNo = winnerOf(pair.find((g) => (g.gameNo as number) % 2 === 1)!);
    const redNo = winnerOf(pair.find((g) => (g.gameNo as number) % 2 === 0)!);
    const roster = await tx.matchParticipant.findMany({
      where: { matchId: parent.id, entryStatus: 'JOINED', teamNo: { in: [blueNo, redNo] } },
      include: { user: true },
    });
    const sum = (no: number) => roster.filter((p) => p.teamNo === no).reduce((acc, p) => acc + p.user.mmr, 0);
    const next = await tx.match.create({
      data: {
        title: this.gameTitle(parent.title, parent.kind, parent.capacity, round + 1, nextSlot),
        scheduledAt: parent.scheduledAt,
        pickType: parent.pickType,
        createdById: parent.createdById,
        capacity: 10,
        teamMode: parent.teamMode,
        kind: parent.kind,
        mapType: parent.mapType,
        parentId: parent.id,
        round: round + 1,
        gameNo: nextSlot,
        blueTeamNo: blueNo,
        redTeamNo: redNo,
        status: 'LOCKED',
        lockedAt: new Date(),
        blueMmrSum: sum(blueNo),
        redMmrSum: sum(redNo),
      },
    });
    for (const p of roster) {
      await tx.matchParticipant.create({
        data: {
          matchId: next.id,
          userId: p.userId,
          entryStatus: 'JOINED',
          joinedAt: p.joinedAt,
          team: p.teamNo === blueNo ? 'BLUE' : 'RED',
          teamNo: p.teamNo,
          position: p.position,
          isCaptain: p.isCaptain,
          pickNo: p.pickNo,
          pickedById: p.pickedById,
          mmrBefore: p.user.mmr,
          mainPositionAtLock: p.mainPositionAtLock ?? p.user.mainPosition,
          subPositionAtLock: p.subPositionAtLock ?? p.user.subPosition,
        },
      });
    }
    return next.id;
  }

  /** 다음 라운드 경기의 대회 코드. 실패해도 결과 반영은 그대로 두고 기록만 남긴다 (방에서 코드 다시 만들기 가능) */
  async issueCodeQuietly(gameId: bigint) {
    if (!this.tournament.canIssueCodes) return;
    await this.issueCode(gameId.toString()).catch((e) => this.log.warn(`다음 라운드 대회 코드 실패 (${gameId}): ${this.riot.describe(e) || (e as Error).message}`));
  }

  async issueCode(id: string) {
    const m = await this.load(id);
    if (m.status !== 'LOCKED') throw new BadRequestException('팀이 확정된 내전만 코드를 만들 수 있어요');
    if (this.isMultiRoom(m)) throw new BadRequestException('대회 코드는 경기마다 만들어요');
    const players = m.participants.filter((p) => p.entryStatus === 'JOINED');
    const missing = players.filter((p) => !p.user.riotPuuid).map((p) => p.user.nickname);
    if (missing.length) throw new BadRequestException(`라이엇 계정이 연결되지 않은 참가자가 있어요: ${missing.join(', ')}`);
    const { tournamentId, code } = await this.tournament.createCode({
      matchId: m.id.toString(),
      scheduledAt: m.scheduledAt,
      puuids: players.map((p) => p.user.riotPuuid!),
      pickType: m.pickType,
      mapType: m.mapType,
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
    const r: any = await this.unlockInner(id, user);
    this.discord.recruitChanged(id);
    return r;
  }

  private async unlockInner(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.parentId) throw new BadRequestException('팀 확정은 방에서 풀어 주세요');
    if (m.status !== 'LOCKED') throw new BadRequestException('팀이 확정된 내전만 풀 수 있어요');
    const back = m.teamMode === 'RELAY' ? 'DRAFTING' : 'OPEN';
    if (this.isMultiRoom(m)) {
      if (m.games.some((g) => g.resultReadyAt || g.status === 'COMPLETED')) throw new BadRequestException('결과가 도착했거나 끝난 경기가 있어 풀 수 없어요');
      const sub = (await this.prisma.match.findMany({ where: { parentId: { in: m.games.map((g) => g.id) } }, select: { id: true } })).map((g) => g.id);
      if (sub.length) {
        await this.prisma.$transaction([
          this.prisma.matchParticipant.deleteMany({ where: { matchId: { in: sub } } }),
          this.prisma.match.deleteMany({ where: { id: { in: sub } } }),
        ]);
      }
      const ids = m.games.map((g) => g.id);
      await this.prisma.$transaction([
        this.prisma.matchParticipant.deleteMany({ where: { matchId: { in: ids } } }),
        this.prisma.match.deleteMany({ where: { id: { in: ids } } }),
        this.prisma.match.update({ where: { id: m.id }, data: { status: back, lockedAt: null } }),
        this.prisma.matchParticipant.updateMany({ where: { matchId: m.id }, data: { mmrBefore: null, mainPositionAtLock: null, subPositionAtLock: null } }),
      ]);
      return this.detail(id, user);
    }
    if (m.resultReadyAt) throw new BadRequestException('이미 경기 결과가 도착한 내전이에요. 관리자가 결과를 반영해 주세요');
    // 3판 2선으로 올려 둔 2·3경기 (반영 전) 도 같이 지운다
    const staged = m.games.filter((g) => g.status === 'LOCKED').map((g) => g.id);
    await this.prisma.$transaction([
      this.prisma.matchParticipant.deleteMany({ where: { matchId: { in: staged } } }),
      this.prisma.match.deleteMany({ where: { id: { in: staged } } }),
      this.prisma.match.update({ where: { id: m.id }, data: { status: back, lockedAt: null, tournamentCode: null, tournamentId: null } }),
      this.prisma.matchParticipant.updateMany({ where: { matchId: m.id }, data: { mmrBefore: null, mainPositionAtLock: null, subPositionAtLock: null } }),
    ]);
    return this.detail(id, user);
  }

  /** 팀 확정 뒤 블루·레드 진영만 맞바꾼다 (가위바위보로 진영을 정한 경우). 방장·관리자 */
  async swapSides(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.status !== 'LOCKED') throw new BadRequestException('팀이 확정된 경기만 진영을 바꿀 수 있어요');
    if (!m.participants.some((p) => p.team)) throw new BadRequestException('팀이 없는 방이에요');
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${m.id} FOR UPDATE`;
      await swapSides(tx, m.id);
    });
    return this.detail(id, user);
  }

  /** 5인 자유랭크·칼바람 모집 종료 (전적·레이팅 없이 끝냄). 방장·관리자 */
  async finish(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.kind !== 'PARTY') throw new BadRequestException('5인 모집만 종료할 수 있어요');
    if (m.status !== 'OPEN') throw new BadRequestException('이미 끝났거나 취소된 모집이에요');
    await this.prisma.match.update({ where: { id: m.id }, data: { status: 'COMPLETED', completedAt: new Date() } });
    this.discord.recruitChanged(id);
    return { ok: true };
  }

  async cancel(id: string, user: User) {
    const r: any = await this.cancelInner(id, user);
    this.discord.recruitChanged(id);
    return r;
  }

  private async cancelInner(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.parentId) throw new BadRequestException('경기 취소는 방에서 해 주세요');
    if (m.status === 'COMPLETED' || m.status === 'CANCELED') throw new BadRequestException('이미 끝났거나 취소된 내전이에요');
    if (m.games.some((g) => g.status === 'COMPLETED')) throw new BadRequestException('이미 끝난 경기가 있는 방은 취소할 수 없어요');
    await this.prisma.$transaction([
      this.prisma.match.updateMany({ where: { parentId: { in: m.games.map((g) => g.id) } }, data: { status: 'CANCELED' } }),
      this.prisma.match.updateMany({ where: { parentId: m.id }, data: { status: 'CANCELED' } }),
      this.prisma.match.update({ where: { id: m.id }, data: { status: 'CANCELED' } }),
    ]);
    return { ok: true };
  }

  /**
   * 내전 삭제 (방과 그 안의 경기, 참가 기록까지). 방장은 결과가 없는 내전만,
   * 관리자는 결과가 있는 내전도 지울 수 있고 그 경기로 바뀐 레이팅·승패를 되돌린다.
   */
  async remove(id: string, user: User) {
    const before = await this.prisma.match.findUnique({ where: { id: BigInt(id) }, select: { discordMessageId: true, title: true, createdById: true, kind: true, mapType: true } });
    const r = await this.removeInner(id, user);
    // 관리자가 남의 내전을 지우면 활동 로그에 남긴다
    if (before && user.role === 'ADMIN' && before.createdById !== user.id) await adminLog(this.prisma, user, '내전 삭제', before.title);
    if (before?.discordMessageId) this.discord.recruitDeleted(before.discordMessageId, before);
    return r;
  }

  private async removeInner(id: string, user: User) {
    const m = await this.load(id);
    this.assertManage(m, user);
    if (m.parentId) throw new BadRequestException('경기 삭제는 방에서 해 주세요');
    const sub = (await this.prisma.match.findMany({ where: { parentId: { in: m.games.map((g) => g.id) } }, select: { id: true } })).map((g) => g.id);
    const ids = [m.id, ...m.games.map((g) => g.id), ...sub];
    const parts = await this.prisma.matchParticipant.findMany({ where: { matchId: { in: ids }, result: { not: null } } });
    if (parts.length && user.role !== 'ADMIN') throw new ForbiddenException('결과가 반영된 내전은 관리자만 삭제할 수 있어요');
    await this.prisma.$transaction(async (tx) => {
      for (const p of parts) {
        await tx.user.update({
          where: { id: p.userId },
          data: {
            mmr: { decrement: p.mmrDelta || 0 },
            games: { decrement: 1 },
            wins: { decrement: p.result === 'WIN' ? 1 : 0 },
            losses: { decrement: p.result === 'LOSS' ? 1 : 0 },
          },
        });
      }
      await tx.mmrHistory.deleteMany({ where: { matchId: { in: ids } } });
      await tx.guestPlay.deleteMany({ where: { matchId: { in: ids } } });
      await tx.matchParticipant.deleteMany({ where: { matchId: { in: ids } } });
      if (sub.length) await tx.match.deleteMany({ where: { id: { in: sub } } });
      await tx.match.deleteMany({ where: { parentId: m.id } });
      await tx.match.delete({ where: { id: m.id } });
    });
    return { ok: true, reverted: parts.length };
  }

  /** 라이엇 대회 콜백: 경기가 끝나면 shortCode로 알려 준다. 결과 반영은 관리자가 새로고침 버튼으로 한다. */
  async markResultReady(shortCode: string) {
    const res = await this.prisma.match.updateMany({ where: { tournamentCode: shortCode, status: 'LOCKED' }, data: { resultReadyAt: new Date() } });
    return res.count;
  }

  /** match-v5 전체 기록 (경기 상세 화면) */
  async riotDetail(id: string) {
    const m = await this.load(id);
    if (!m.riotMatchId && m.replayStats) {
      const info = JSON.parse(m.replayStats) as ReplayInfo;
      const desc = await this.riot.describeReplay(info);
      const find = this.replayMatcher(m);
      return {
        available: true,
        ...desc,
        players: desc.players.map((pl: any) => {
          const member = find(pl);
          const { puuid, gameName, tagLine, ...rest } = pl;
          return { ...rest, memberId: member?.userId.toString() ?? null, nickname: member?.user.nickname ?? null };
        }),
      };
    }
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
    if (!m.riotMatchId && m.replayStats) {
      const info = JSON.parse(m.replayStats) as ReplayInfo;
      const find = this.replayMatcher(m);
      const rp = info.players.find((x) => find(x)?.userId === p.userId);
      if (!rp) return { available: false, reason: '리플레이에서 이 회원을 찾지 못했어요' };
      const b = await this.riot.buildFromReplay(info, rp);
      return { available: true, matchId: m.id.toString(), title: m.title, scheduledAt: m.scheduledAt, riotId: p.user.nickname, mmrDelta: p.mmrDelta, ...b };
    }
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

  /** 리플레이 플레이어 → 이 내전 참가자 (PUUID 먼저, 없으면 라이엇 ID) */
  private replayMatcher(m: MatchWithParts) {
    const players = m.participants.filter((p) => p.entryStatus === 'JOINED');
    const byPuuid = new Map(players.filter((p) => p.user.riotPuuid).map((p) => [p.user.riotPuuid!, p]));
    const byId = new Map(players.map((p) => [riotIdKey(p.user.riotGameName, p.user.riotTagLine), p]));
    return (r: { puuid?: string | null; gameName?: string | null; tagLine?: string | null; name?: string | null }) =>
      (r.puuid && byPuuid.get(r.puuid)) ||
      (r.gameName && byId.get(riotIdKey(r.gameName, r.tagLine))) ||
      (r.name && r.name.includes('#') ? byId.get(riotIdKey(r.name.split('#')[0], r.name.split('#')[1])) : undefined) ||
      undefined;
  }

  static lanes = LANES;
}
