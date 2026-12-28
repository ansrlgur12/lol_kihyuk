import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { Position, Prisma, Team, User } from '@prisma/client';
import { config } from '../common/config';
import { mmrDelta } from '../domain/mmr';
import { parseReplay, ReplayParseError, riotIdKey, type ReplayInfo } from '../domain/replay';
import { LANES, riotTeamPositionToLane, type Lane, type PositionValue } from '../domain/positions';
import { PrismaService } from '../prisma/prisma.service';
import { DdragonService } from '../riot/ddragon.service';
import { RiotService } from '../riot/riot.service';
import { TournamentService } from '../riot/tournament.service';
import { MatchesService } from './matches.service';

interface PreviewRow {
  userId: string;
  nickname: string;
  team: Team;
  assignedPosition: Lane | null;
  position: Lane | null; // 반영할 포지션 (기본: 팀 나눌 때 배정)
  riotPosition: Lane | null; // 실제 경기 기록의 포지션
  positionMismatch: boolean;
  mainPosition: PositionValue | null;
  subPosition: PositionValue | null;
  result: 'WIN' | 'LOSS';
  mmrBefore: number;
  delta: number;
  mmrAfter: number;
  champion: any;
  championKey: string | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
}

/**
 * 내전 결과 반영 (관리자만).
 * 대회 코드(tournament-v5 games/by-code)로 이긴 팀·진 팀 puuid를 받아 명단과 맞추고,
 * match-v5 기록으로 챔피언·KDA·포지션을 채운다. 운영 키 승인 전에는 열리지 않는다.
 */
@Injectable()
export class ResultsService {
  private readonly log = new Logger('Results');
  constructor(
    private readonly prisma: PrismaService,
    private readonly matches: MatchesService,
    private readonly tournament: TournamentService,
    private readonly riot: RiotService,
    private readonly dd: DdragonService,
  ) {}

  private normalizePositions(input?: Record<string, string>): Map<string, Lane> {
    const out = new Map<string, Lane>();
    for (const [k, v] of Object.entries(input || {})) {
      if ((LANES as readonly string[]).includes(v)) out.set(k, v as Lane);
    }
    return out;
  }

  /** 리플레이 파일(.rofl)을 읽어 이 경기에 저장하고 미리 보기를 돌려준다. 반영은 apply에서 한다. */
  async uploadReplay(matchId: string, file: Buffer | undefined, overrides?: Record<string, string>) {
    if (!file?.length) throw new BadRequestException('리플레이 파일을 골라 주세요');
    const m = await this.matches.load(matchId);
    if ((m.capacity > 10 || m.kind === 'TOURNAMENT') && !m.parentId) throw new BadRequestException('결과는 경기별로 올려 주세요');
    if (m.status !== 'LOCKED') throw new BadRequestException('팀이 확정된 내전만 결과를 올릴 수 있어요');
    let info: ReplayInfo;
    try {
      info = parseReplay(file);
    } catch (e) {
      if (e instanceof ReplayParseError) throw new BadRequestException(e.message);
      throw e;
    }
    const hash = createHash('sha256').update(file).digest('hex');
    const used = await this.prisma.match.findFirst({ where: { replayHash: hash, id: { not: m.id } }, select: { id: true } });
    if (used) throw new BadRequestException('다른 경기에 이미 올린 리플레이 파일이에요');
    await this.prisma.match.update({
      where: { id: m.id },
      data: { replayStats: JSON.stringify(info), replayHash: hash, replayUploadedAt: new Date() },
    });
    return this.preview(matchId, overrides);
  }

  async preview(matchId: string, overrides?: Record<string, string>) {
    const m = await this.matches.load(matchId);
    if ((m.capacity > 10 || m.kind === 'TOURNAMENT') && !m.parentId) throw new BadRequestException('결과는 경기별로 불러와요');
    if (m.status !== 'LOCKED') throw new BadRequestException('팀이 확정된 내전만 결과를 불러올 수 있어요');
    if (m.replayStats) return this.previewFromReplay(m, JSON.parse(m.replayStats) as ReplayInfo, overrides);
    if (!this.tournament.canFetchResults) return { ready: false, reason: '리플레이 파일을 올려 주세요' };
    if (!m.tournamentCode) return { ready: false, reason: '대회 코드가 아직 없어요. 코드를 먼저 만들어 주세요' };

    let games;
    try {
      games = await this.tournament.gamesByCode(m.tournamentCode);
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      return { ready: false, reason: `라이엇에서 결과를 가져오지 못했어요: ${this.riot.describe(e)}` };
    }
    if (!games.length) return { ready: false, reason: '아직 이 코드로 끝난 경기가 없어요. 경기가 끝나고 잠시 뒤 다시 눌러 주세요' };
    const game = [...games].sort((a, b) => (b.startTime || 0) - (a.startTime || 0))[0];

    const players = m.participants.filter((p) => p.entryStatus === 'JOINED');
    const byPuuid = new Map(players.filter((p) => p.user.riotPuuid).map((p) => [p.user.riotPuuid!, p]));
    const winners = (game.winningTeam || []).map((t) => t.puuid);
    const losers = (game.losingTeam || []).map((t) => t.puuid);
    const unknown = [...winners, ...losers].filter((pu) => !byPuuid.has(pu));
    const missing = players.filter((p) => !p.user.riotPuuid || ![...winners, ...losers].includes(p.user.riotPuuid)).map((p) => p.user.nickname);

    const winTeams = new Set(winners.map((pu) => byPuuid.get(pu)?.team).filter(Boolean));
    const loseTeams = new Set(losers.map((pu) => byPuuid.get(pu)?.team).filter(Boolean));
    const problems: string[] = [];
    if (unknown.length) problems.push(`등록되지 않은 계정 ${unknown.length}명이 경기에 있었어요`);
    if (missing.length) problems.push(`경기 기록에 없는 참가자: ${missing.join(', ')}`);
    if (winTeams.size !== 1 || loseTeams.size !== 1 || [...winTeams][0] === [...loseTeams][0]) {
      problems.push('경기에서 이긴 팀 명단이 사이트의 블루·레드 팀과 맞지 않아요');
    }
    const winnerTeam = (winTeams.size === 1 ? [...winTeams][0] : null) as Team | null;

    const riotMatchId = `${config.riot.platform.toUpperCase()}_${game.gameId}`;
    let detail: any = null;
    try {
      detail = await this.riot.match(riotMatchId);
    } catch (e) {
      this.log.warn(`match-v5 ${riotMatchId}: ${this.riot.describe(e)}`);
    }
    const stat = new Map<string, any>((detail?.info?.participants || []).map((p: any) => [p.puuid, p]));
    const fix = this.normalizePositions(overrides);

    const rows: PreviewRow[] = await Promise.all(
      players.map(async (p) => {
        const s = p.user.riotPuuid ? stat.get(p.user.riotPuuid) : null;
        const riotPosition = s ? riotTeamPositionToLane(s.teamPosition) : null;
        const assigned = (p.position as Lane) || null;
        const position = fix.get(p.userId.toString()) || assigned;
        const won = !!winnerTeam && p.team === winnerTeam;
        const before = p.mmrBefore ?? p.user.mmr;
        const delta = (m.mapType === 'HOWLING_ABYSS' ? 0 : mmrDelta(won, position, (p.mainPositionAtLock ?? p.user.mainPosition) as PositionValue));
        return {
          userId: p.userId.toString(),
          nickname: p.user.nickname,
          team: p.team as Team,
          assignedPosition: assigned,
          position,
          riotPosition,
          positionMismatch: !!riotPosition && riotPosition !== position,
          mainPosition: (p.mainPositionAtLock ?? p.user.mainPosition) as PositionValue,
          subPosition: (p.subPositionAtLock ?? p.user.subPosition) as PositionValue,
          result: won ? 'WIN' : 'LOSS',
          mmrBefore: before,
          delta,
          mmrAfter: p.user.mmr + delta,
          championKey: s?.championName ?? null,
          champion: s ? await this.dd.champion(s.championName) : null,
          kills: s?.kills ?? null,
          deaths: s?.deaths ?? null,
          assists: s?.assists ?? null,
        };
      }),
    );

    return {
      ready: problems.length === 0,
      problems,
      reason: problems.length ? '명단이 맞지 않아 반영할 수 없어요' : null,
      winnerTeam,
      gameId: game.gameId,
      riotMatchId,
      startTime: game.startTime,
      matchDetailLoaded: !!detail,
      rows,
    };
  }

  private async previewFromReplay(m: any, info: ReplayInfo, overrides?: Record<string, string>) {
    const players = m.participants.filter((p: any) => p.entryStatus === 'JOINED');
    const byPuuid = new Map<string, any>(players.filter((p: any) => p.user.riotPuuid).map((p: any) => [p.user.riotPuuid, p]));
    const byId = new Map<string, any>(players.map((p: any) => [riotIdKey(p.user.riotGameName, p.user.riotTagLine), p]));
    const findP = (r: ReplayInfo['players'][number]) =>
      (r.puuid && byPuuid.get(r.puuid)) ||
      (r.gameName && byId.get(riotIdKey(r.gameName, r.tagLine))) ||
      (r.name && r.name.includes('#') ? byId.get(riotIdKey(r.name.split('#')[0], r.name.split('#')[1])) : null) ||
      null;

    const stat = new Map<string, ReplayInfo['players'][number]>();
    const unknown: string[] = [];
    for (const r of info.players) {
      const p = findP(r);
      if (p) stat.set(p.userId.toString(), r);
      else unknown.push(r.gameName ? `${r.gameName}#${r.tagLine ?? ''}` : r.name || '이름 없음');
    }
    const missing = players.filter((p: any) => !stat.has(p.userId.toString())).map((p: any) => p.user.nickname);
    const winTeams = new Set(players.filter((p: any) => stat.get(p.userId.toString())?.win).map((p: any) => p.team));
    const loseTeams = new Set(players.filter((p: any) => stat.has(p.userId.toString()) && !stat.get(p.userId.toString())!.win).map((p: any) => p.team));
    const problems: string[] = [];
    if (unknown.length) problems.push(`이 경기 명단에 없는 플레이어: ${unknown.join(', ')}`);
    if (missing.length) problems.push(`리플레이에 없는 참가자: ${missing.join(', ')}`);
    if (winTeams.size !== 1 || loseTeams.size !== 1 || [...winTeams][0] === [...loseTeams][0]) {
      problems.push('리플레이의 이긴 팀 명단이 사이트의 블루·레드 팀과 맞지 않아요');
    }
    const winnerTeam = (winTeams.size === 1 ? [...winTeams][0] : null) as Team | null;
    const fix = this.normalizePositions(overrides);

    const rows: PreviewRow[] = await Promise.all(
      players.map(async (p: any) => {
        const s = stat.get(p.userId.toString());
        const riotPosition = s ? riotTeamPositionToLane(s.position) : null;
        const assigned = (p.position as Lane) || null;
        const position = fix.get(p.userId.toString()) || assigned;
        const won = !!winnerTeam && p.team === winnerTeam;
        const before = p.mmrBefore ?? p.user.mmr;
        const delta = m.mapType === 'HOWLING_ABYSS' ? 0 : mmrDelta(won, position, (p.mainPositionAtLock ?? p.user.mainPosition) as PositionValue);
        return {
          userId: p.userId.toString(),
          nickname: p.user.nickname,
          team: p.team as Team,
          assignedPosition: assigned,
          position,
          riotPosition,
          positionMismatch: !!riotPosition && riotPosition !== position,
          mainPosition: (p.mainPositionAtLock ?? p.user.mainPosition) as PositionValue,
          subPosition: (p.subPositionAtLock ?? p.user.subPosition) as PositionValue,
          result: won ? 'WIN' : 'LOSS',
          mmrBefore: before,
          delta,
          mmrAfter: p.user.mmr + delta,
          championKey: s?.champion ?? null,
          champion: s?.champion ? await this.dd.champion(s.champion) : null,
          kills: s?.kills ?? null,
          deaths: s?.deaths ?? null,
          assists: s?.assists ?? null,
        };
      }),
    );
    return {
      ready: problems.length === 0,
      problems,
      reason: problems.length ? '명단이 맞지 않아 반영할 수 없어요' : null,
      source: 'REPLAY',
      winnerTeam,
      gameId: null,
      riotMatchId: null,
      gameVersion: info.gameVersion,
      gameLength: info.gameLength,
      matchDetailLoaded: true,
      rows,
    };
  }

  async apply(matchId: string, overrides: Record<string, string> | undefined, admin: User) {
    const pv: any = await this.preview(matchId, overrides);
    if (!pv.ready) throw new BadRequestException(pv.reason || '결과를 반영할 수 없어요');
    const rows: PreviewRow[] = pv.rows;
    let nextGame = null as bigint | null;
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.match.updateMany({
        where: { id: BigInt(matchId), status: 'LOCKED' },
        data: { status: 'COMPLETED', winnerTeam: pv.winnerTeam, completedAt: new Date(), riotMatchId: pv.riotMatchId },
      });
      if (res.count !== 1) throw new BadRequestException('이미 반영됐거나 상태가 바뀐 내전이에요');
      await this.applyRows(tx, BigInt(matchId), rows, admin, true);
      // 여러 경기로 나뉜 방: 방 마무리, 토너먼트면 이긴 팀을 다음 라운드로
      nextGame = await this.matches.afterGameResult(tx, BigInt(matchId));
    });
    if (nextGame) await this.matches.issueCodeQuietly(nextGame);
    const created = nextGame as bigint | null;
    return { ok: true, nextGameId: created ? created.toString() : null };
  }

  /** 참가자 10명의 결과·내전MMR·전적·기록을 한 트랜잭션에서 반영 */
  private async applyRows(tx: Prisma.TransactionClient, matchId: bigint, rows: PreviewRow[], admin: User, withStats: boolean) {
    for (const r of rows) {
      const uid = BigInt(r.userId);
      const cur = await tx.user.findUniqueOrThrow({ where: { id: uid } });
      const after = cur.mmr + r.delta;
      await tx.matchParticipant.update({
        where: { matchId_userId: { matchId, userId: uid } },
        data: {
          result: r.result,
          mmrDelta: r.delta,
          position: r.position as Position,
          ...(withStats
            ? { championKey: r.championKey, riotPosition: r.riotPosition, kills: r.kills, deaths: r.deaths, assists: r.assists }
            : {}),
        },
      });
      await tx.user.update({
        where: { id: uid },
        data: {
          mmr: after,
          games: { increment: 1 },
          wins: { increment: r.result === 'WIN' ? 1 : 0 },
          losses: { increment: r.result === 'LOSS' ? 1 : 0 },
        },
      });
      await tx.mmrHistory.create({
        data: { userId: uid, matchId, type: 'MATCH', mmrBefore: cur.mmr, mmrAfter: after, delta: r.delta, createdById: admin.id },
      });
    }
  }

  /**
   * 완료된 결과 수정: 그 경기 변동만큼 되돌리는 REVERT 기록을 남기고 새 결과로 다시 계산한다.
   * 그 뒤 경기까지 연쇄로 다시 계산하지는 않는다 (설계 문서 "결과 수정과 취소").
   */
  async edit(matchId: string, winnerTeam: Team, overrides: Record<string, string> | undefined, reason: string, admin: User) {
    const m = await this.matches.load(matchId);
    if (m.status !== 'COMPLETED') throw new BadRequestException('완료된 내전만 결과를 고칠 수 있어요');
    if (m.kind === 'TOURNAMENT' && m.parentId && m.round) {
      const later = await this.prisma.match.count({ where: { parentId: m.parentId, round: { gt: m.round } } });
      if (later) throw new BadRequestException('다음 라운드 경기가 이미 만들어져서 승패를 바꿀 수 없어요');
    }
    const fix = this.normalizePositions(overrides);
    const players = m.participants.filter((p) => p.entryStatus === 'JOINED' && p.result);
    await this.prisma.$transaction(async (tx) => {
      for (const p of players) {
        const cur = await tx.user.findUniqueOrThrow({ where: { id: p.userId } });
        const back = -(p.mmrDelta || 0);
        await tx.user.update({
          where: { id: p.userId },
          data: {
            mmr: cur.mmr + back,
            games: { decrement: 1 },
            wins: { decrement: p.result === 'WIN' ? 1 : 0 },
            losses: { decrement: p.result === 'LOSS' ? 1 : 0 },
          },
        });
        await tx.mmrHistory.create({
          data: { userId: p.userId, matchId: m.id, type: 'REVERT', mmrBefore: cur.mmr, mmrAfter: cur.mmr + back, delta: back, reason, createdById: admin.id },
        });
      }
      const rows: PreviewRow[] = players.map((p) => {
        const position = fix.get(p.userId.toString()) || (p.position as Lane);
        const won = p.team === winnerTeam;
        const delta = (m.mapType === 'HOWLING_ABYSS' ? 0 : mmrDelta(won, position, (p.mainPositionAtLock ?? p.user.mainPosition) as PositionValue));
        return {
          userId: p.userId.toString(),
          nickname: p.user.nickname,
          team: p.team as Team,
          assignedPosition: p.position as Lane,
          position,
          riotPosition: (p.riotPosition as Lane) || null,
          positionMismatch: false,
          mainPosition: null,
          subPosition: null,
          result: won ? 'WIN' : 'LOSS',
          mmrBefore: p.mmrBefore ?? 0,
          delta,
          mmrAfter: 0,
          champion: null,
          championKey: p.championKey,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
        };
      });
      await tx.match.update({ where: { id: m.id }, data: { winnerTeam } });
      await this.applyRows(tx, m.id, rows, admin, false);
    });
    return { ok: true };
  }
}
