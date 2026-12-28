import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DdragonService } from '../riot/ddragon.service';

/** 내전 기록(match_participants)으로 계산하는 개인 통계 */
@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService, private readonly dd: DdragonService) {}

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

  /** 회원별 현재 연승(+)·연패(-) */
  async streaks(userIds: bigint[]): Promise<Map<string, number>> {
    const rows = await this.prisma.matchParticipant.findMany({
      where: { userId: { in: userIds }, result: { not: null }, match: { status: 'COMPLETED' } },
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
      include: { match: { select: { id: true, title: true, scheduledAt: true, completedAt: true, winnerTeam: true, riotMatchId: true, mapType: true } } },
      orderBy: [{ match: { completedAt: 'desc' } }, { matchId: 'desc' }],
    });
    // 전적·평균 KDA·포지션·챔피언·팀원 통계는 협곡 내전만 (칼바람 제외)
    const rift = mine.filter((m) => m.match.mapType !== 'HOWLING_ABYSS');
    const games = rift.length;
    const wins = rift.filter((m) => m.result === 'WIN').length;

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
        title: m.match.title,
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
