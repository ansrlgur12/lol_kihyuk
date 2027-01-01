import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DdragonService } from '../riot/ddragon.service';
import { riotIdKey, type ReplayInfo } from '../domain/replay';
import { seriesTitle, titleSelect } from '../matches/sides';

/** 한 경기에서 한 사람의 상세 수치 (리플레이에서 읽음) */
interface Detail {
  damage: number | null;
  cs: number | null;
  minutes: number | null;
}

/** 내전 기록(match_participants)으로 계산하는 개인 통계 */
@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService, private readonly dd: DdragonService) {}

  /** 경기별 리플레이 수치 캐시 (리플레이 기록은 바뀌지 않는다). 키: 경기 id */
  private replayCache = new Map<string, ReplayInfo | null>();

  private async replays(matchIds: bigint[]): Promise<Map<string, ReplayInfo | null>> {
    const missing = matchIds.filter((id) => !this.replayCache.has(id.toString()));
    if (missing.length) {
      const rows = await this.prisma.match.findMany({ where: { id: { in: missing } }, select: { id: true, replayStats: true } });
      for (const r of rows) {
        let info: ReplayInfo | null = null;
        try {
          info = r.replayStats ? (JSON.parse(r.replayStats) as ReplayInfo) : null;
        } catch {
          info = null;
        }
        if (this.replayCache.size > 2000) this.replayCache.clear();
        this.replayCache.set(r.id.toString(), info);
      }
    }
    return new Map(matchIds.map((id) => [id.toString(), this.replayCache.get(id.toString()) ?? null]));
  }

  /** 기간별 성적 묶음: 승률, KDA, 평균 피해량, DPM, 분당 CS, 평균 CS, 평균 데스, 분석 경기 */
  private perf(rows: { result: string | null; kills: number | null; deaths: number | null; assists: number | null; detail: Detail | null }[]) {
    const games = rows.length;
    const wins = rows.filter((r) => r.result === 'WIN').length;
    const k = rows.filter((r) => r.kills !== null);
    const sum = (arr: any[], f: (x: any) => number) => arr.reduce((a, x) => a + f(x), 0);
    const kills = sum(k, (r) => r.kills || 0);
    const deaths = sum(k, (r) => r.deaths || 0);
    const assists = sum(k, (r) => r.assists || 0);
    const det = rows.map((r) => r.detail).filter((d): d is Detail => !!d && d.damage !== null && d.cs !== null && !!d.minutes);
    const mins = sum(det, (d) => d.minutes || 0);
    const r1 = (v: number) => Math.round(v * 10) / 10;
    return {
      games,
      winRate: games ? Math.round((wins / games) * 100) : null,
      kda: k.length ? (deaths ? Math.round(((kills + assists) / deaths) * 100) / 100 : null) : null,
      perfect: k.length > 0 && deaths === 0,
      avgDeaths: k.length ? r1(deaths / k.length) : null,
      avgDamage: det.length ? Math.round(sum(det, (d) => d.damage || 0) / det.length) : null,
      dpm: det.length && mins ? Math.round(sum(det, (d) => d.damage || 0) / mins) : null,
      csPerMin: det.length && mins ? Math.round((sum(det, (d) => d.cs || 0) / mins) * 100) / 100 : null,
      avgCs: det.length ? r1(sum(det, (d) => d.cs || 0) / det.length) : null,
      analyzed: det.length,
    };
  }

  /** 회원별 협곡 내전 판수·승수 (칼바람 제외) */
  async riftRecords(): Promise<Map<string, { games: number; wins: number }>> {
    const where = { result: { not: null }, match: { status: 'COMPLETED' as const, mapType: 'SUMMONERS_RIFT' } };
    const [games, wins] = await Promise.all([
      this.prisma.matchParticipant.groupBy({ by: ['userId'], where, _count: { _all: true } }),
      this.prisma.matchParticipant.groupBy({ by: ['userId'], where: { ...where, result: 'WIN' as const }, _count: { _all: true } }),
    ]);
    const w = new Map(wins.map((r) => [r.userId.toString(), r._count._all]));
    return new Map(games.map((r) => [r.userId.toString(), { games: r._count._all, wins: w.get(r.userId.toString()) ?? 0 }]));
  }

  /** 회원 정보의 판수·승패를 협곡 내전 기준으로 바꾼다 (칼바람 제외) */
  withRiftRecord<T extends { id: string; games: number; wins: number; losses: number }>(u: T, rec: Map<string, { games: number; wins: number }>): T {
    const x = rec.get(u.id) ?? { games: 0, wins: 0 };
    return { ...u, games: x.games, wins: x.wins, losses: x.games - x.wins };
  }

  /** 회원별 현재 연승(+)·연패(-), 협곡 내전만 (칼바람 제외) */
  async streaks(userIds: bigint[]): Promise<Map<string, number>> {
    const rows = await this.prisma.matchParticipant.findMany({
      where: { userId: { in: userIds }, result: { not: null }, match: { status: 'COMPLETED', mapType: 'SUMMONERS_RIFT' } },
      select: { userId: true, result: true, match: { select: { completedAt: true, id: true } } },
      orderBy: [{ match: { completedAt: 'desc' } }, { matchId: 'desc' }],
    });
    const out = new Map<string, number>();
    const done = new Set<string>();
    for (const r of rows) {
      const k = r.userId.toString();
      if (done.has(k)) continue;
      const cur = out.get(k) ?? 0;
      const win = r.result === 'WIN';
      if (cur === 0) out.set(k, win ? 1 : -1);
      else if ((cur > 0) === win) out.set(k, cur + (win ? 1 : -1));
      else done.add(k);
    }
    return out;
  }

  async memberStats(userId: bigint) {
    const mine = await this.prisma.matchParticipant.findMany({
      where: { userId, result: { not: null }, match: { status: 'COMPLETED' } },
      include: { match: { select: { id: true, ...titleSelect, scheduledAt: true, completedAt: true, winnerTeam: true, riotMatchId: true, mapType: true } } },
      orderBy: [{ match: { completedAt: 'desc' } }, { matchId: 'desc' }],
    });
    // 전적·평균 KDA·포지션·챔피언·팀원 통계는 협곡 내전만 (칼바람 제외)
    const rift = mine.filter((m) => m.match.mapType !== 'HOWLING_ABYSS');
    const games = rift.length;
    const wins = rift.filter((m) => m.result === 'WIN').length;

    // 성적 지표: 리플레이 기록에서 이 회원의 피해량·CS·경기 시간을 찾는다
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { riotPuuid: true, riotGameName: true, riotTagLine: true } });
    const myKey = riotIdKey(me?.riotGameName, me?.riotTagLine);
    const infos = await this.replays(rift.map((m) => m.matchId));
    const detailOf = (matchId: bigint): Detail | null => {
      const info = infos.get(matchId.toString());
      if (!info) return null;
      const p = info.players.find(
        (x) =>
          (me?.riotPuuid && x.puuid === me.riotPuuid) ||
          (x.gameName && riotIdKey(x.gameName, x.tagLine) === myKey) ||
          (x.name && x.name.includes('#') && riotIdKey(x.name.split('#')[0], x.name.split('#')[1]) === myKey),
      );
      if (!p) return null;
      const st = p.stats || {};
      const has = (k: string) => typeof st[k] === 'number';
      return {
        damage: has('TOTAL_DAMAGE_DEALT_TO_CHAMPIONS') ? st.TOTAL_DAMAGE_DEALT_TO_CHAMPIONS : null,
        cs: has('MINIONS_KILLED') || has('NEUTRAL_MINIONS_KILLED') ? (st.MINIONS_KILLED || 0) + (st.NEUTRAL_MINIONS_KILLED || 0) : null,
        minutes: info.gameLength ? info.gameLength / 60000 : null,
      };
    };
    const perfRows = rift.map((m) => ({ result: m.result, kills: m.kills, deaths: m.deaths, assists: m.assists, at: m.match.completedAt ?? m.match.scheduledAt, detail: detailOf(m.matchId) }));
    const since30 = Date.now() - 30 * 86400_000;
    const performance = {
      recent20: this.perf(perfRows.slice(0, 20)),
      days30: this.perf(perfRows.filter((r) => r.at && new Date(r.at).getTime() >= since30)),
      all: this.perf(perfRows),
    };

    const byPos = new Map<string, { position: string; games: number; wins: number }>();
    for (const m of rift) {
      const k = m.position || 'UNKNOWN';
      const s = byPos.get(k) || { position: k, games: 0, wins: 0 };
      s.games++;
      if (m.result === 'WIN') s.wins++;
      byPos.set(k, s);
    }

    const byChamp = new Map<string, { championKey: string; games: number; wins: number; k: number; d: number; a: number }>();
    for (const m of rift) {
      if (!m.championKey) continue;
      const s = byChamp.get(m.championKey) || { championKey: m.championKey, games: 0, wins: 0, k: 0, d: 0, a: 0 };
      s.games++;
      if (m.result === 'WIN') s.wins++;
      s.k += m.kills || 0;
      s.d += m.deaths || 0;
      s.a += m.assists || 0;
      byChamp.set(m.championKey, s);
    }
    const champions = await Promise.all(
      [...byChamp.values()]
        .sort((a, b) => b.games - a.games)
        .slice(0, 8)
        .map(async (c) => ({ ...c, champion: await this.dd.champion(c.championKey) })),
    );

    // 같은 팀으로 함께한 회원, 상대로 만난 회원
    const matchIds = rift.map((m) => m.matchId);
    const others = matchIds.length
      ? await this.prisma.matchParticipant.findMany({
          where: { matchId: { in: matchIds }, userId: { not: userId }, result: { not: null } },
          select: { matchId: true, team: true, userId: true, user: { select: { nickname: true } } },
        })
      : [];
    const myTeam = new Map(rift.map((m) => [m.matchId.toString(), { team: m.team, win: m.result === 'WIN' }]));
    const duo = new Map<string, { userId: string; nickname: string; games: number; wins: number }>();
    const rival = new Map<string, { userId: string; nickname: string; games: number; wins: number }>();
    for (const o of others) {
      const me = myTeam.get(o.matchId.toString());
      if (!me) continue;
      const target = o.team === me.team ? duo : rival;
      const k = o.userId.toString();
      const s = target.get(k) || { userId: k, nickname: o.user.nickname, games: 0, wins: 0 };
      s.games++;
      if (me.win) s.wins++;
      target.set(k, s);
    }
    const rate = (s: { games: number; wins: number }) => (s.games ? s.wins / s.games : 0);
    const sortBest = (arr: any[]) => arr.filter((s) => s.games >= 2).sort((a, b) => rate(b) - rate(a) || b.games - a.games);

    const kdaGames = rift.filter((m) => m.kills !== null);
    const recent = await Promise.all(
      mine.slice(0, 10).map(async (m) => ({
        matchId: m.matchId.toString(),
        title: seriesTitle(m.match),
        scheduledAt: m.match.scheduledAt,
        team: m.team,
        position: m.position,
        result: m.result,
        mmrDelta: m.mmrDelta,
        hasDetail: !!m.match.riotMatchId,
        champion: m.championKey ? await this.dd.champion(m.championKey) : null,
        kills: m.kills,
        deaths: m.deaths,
        assists: m.assists,
      })),
    );

    return {
      performance,
      games,
      wins,
      losses: games - wins,
      winRate: games ? Math.round((wins / games) * 100) : 0,
      avgKda: kdaGames.length
        ? {
            kills: +(kdaGames.reduce((s, m) => s + (m.kills || 0), 0) / kdaGames.length).toFixed(1),
            deaths: +(kdaGames.reduce((s, m) => s + (m.deaths || 0), 0) / kdaGames.length).toFixed(1),
            assists: +(kdaGames.reduce((s, m) => s + (m.assists || 0), 0) / kdaGames.length).toFixed(1),
          }
        : null,
      recent,
      positions: [...byPos.values()].map((p) => ({ ...p, winRate: Math.round((p.wins / p.games) * 100) })),
      champions,
      bestDuos: sortBest([...duo.values()]).slice(0, 3),
      toughestRivals: [...rival.values()].filter((s) => s.games >= 2).sort((a, b) => rate(a) - rate(b) || b.games - a.games).slice(0, 3),
      mostPlayedWith: [...duo.values()].sort((a, b) => b.games - a.games).slice(0, 3),
    };
  }
}
