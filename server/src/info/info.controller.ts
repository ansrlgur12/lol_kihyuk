import { Controller, Get } from '@nestjs/common';
import type { User } from '@prisma/client';
import { CurrentUser, Public } from '../common/auth';
import { verdict } from '../domain/patch-notes';
import { PatchNotesService } from './patch-notes.service';
import { RiotRefreshService } from './riot-refresh.service';
import { config } from '../common/config';
import { PrismaService } from '../prisma/prisma.service';
import { DdragonService } from '../riot/ddragon.service';
import { RiotCacheService } from '../riot/riot-cache.service';
import { RiotService } from '../riot/riot.service';

/** 홈 화면: 클랜 소식 + 라이엇 정보(패치 버전, 무료 챔피언, 서버 상태, 게임 중인 클랜원) */
@Controller('info')
export class InfoController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly riot: RiotService,
    private readonly dd: DdragonService,
    private readonly cache: RiotCacheService,
    private readonly patch: PatchNotesService,
    private readonly refresh: RiotRefreshService,
  ) {}

  /** 최신 공식 패치노트(챔피언 변경)를 상향·하향·조정으로 나눠 준다. 3시간마다 자동으로 새로 읽음 */
  @Public()
  @Get('patch-notes')
  async patchNotes() {
    const data = await this.patch.latest();
    if (!data) return { patch: null, url: null, publishedAt: null, fetchedAt: null, champions: [], error: '패치노트를 불러오지 못했어요.' };
    const champs = await this.dd.champions();
    const byName = new Map<string, any>();
    for (const c of champs.values()) byName.set(c.name.replace(/\s/g, ''), c);
    const champions = await Promise.all(
      data.champions.map(async (c) => {
        const info = byName.get(String(c.name).replace(/\s/g, ''));
        const spells = info ? await this.dd.championSpells(info.id) : null;
        return {
          name: c.name,
          image: info?.image ?? null,
          verdict: verdict(c),
          summary: c.summary,
          abilities: c.abilities.map((a) => {
            const icon = a.slot === 'P' ? spells?.passive : a.slot ? spells?.spells.find((s) => s.key === a.slot) : null;
            return { ...a, image: icon?.image || null };
          }),
        };
      }),
    );
    return { patch: data.patch, url: data.url, publishedAt: data.publishedAt, fetchedAt: data.fetchedAt, champions };
  }

  @Get('dashboard')
  async dashboard(@CurrentUser() me: User) {
    const now = new Date();
    const [upcoming, recent, top, myNext, memberCount, totalMatches, parties] = await Promise.all([
      this.prisma.match.findMany({
        where: { status: { in: ['OPEN', 'DRAFTING', 'LOCKED'] }, parentId: null, kind: { not: 'PARTY' } },
        orderBy: { scheduledAt: 'asc' },
        take: 5,
        include: { participants: { where: { entryStatus: 'JOINED' }, select: { userId: true } } },
      }),
      this.prisma.match.findMany({ where: { status: 'COMPLETED', winnerTeam: { not: null } }, orderBy: { completedAt: 'desc' }, take: 5 }),
      this.riftTop5(),
      this.prisma.match.findFirst({
        where: { status: { in: ['OPEN', 'DRAFTING', 'LOCKED'] }, parentId: null, kind: { not: 'PARTY' }, participants: { some: { userId: me.id, entryStatus: { in: ['JOINED', 'WAITING'] } } } },
        orderBy: { scheduledAt: 'asc' },
      }),
      this.prisma.user.count({ where: { status: 'ACTIVE' } }),
      this.prisma.match.count({ where: { status: 'COMPLETED', winnerTeam: { not: null }, mapType: 'SUMMONERS_RIFT' } }),
      // 인원 모집: 참가 신청 중인 내전 + 5인 모집(자유랭크·칼바람, 시작 시간이 6시간 넘게 지나지 않은 방)
      this.prisma.match.findMany({
        where: {
          status: 'OPEN',
          parentId: null,
          OR: [{ kind: 'SCRIM' }, { kind: 'PARTY', scheduledAt: { gte: new Date(now.getTime() - 6 * 3600_000) } }],
        },
        orderBy: { scheduledAt: 'asc' },
        take: 10,
        include: { participants: { where: { entryStatus: 'JOINED' }, select: { userId: true } } },
      }),
    ]);

    const riotInfo: any = { enabled: this.riot.enabled, errors: [] as string[] };
    riotInfo.version = await this.dd.version();
    if (this.riot.enabled) {
      await this.checkSelf(me).catch(() => undefined);
      riotInfo.liveMembers = await this.liveMembers();
    }

    return {
      now,
      memberCount,
      totalMatches,
      parties: parties.map((m) => ({ id: m.id.toString(), kind: m.kind, title: m.title, scheduledAt: m.scheduledAt, startWhenFull: m.startWhenFull, mapType: m.mapType, joined: m.participants.length, capacity: m.capacity })),
      upcoming: upcoming.map((m) => ({ id: m.id.toString(), title: m.title, scheduledAt: m.scheduledAt, startWhenFull: m.startWhenFull, status: m.status, joined: m.participants.length, capacity: m.capacity })),
      recent: recent.map((m) => ({ id: m.id.toString(), title: m.title, scheduledAt: m.scheduledAt, winnerTeam: m.winnerTeam, blueMmrSum: m.blueMmrSum, redMmrSum: m.redMmrSum })),
      top,
      myNext: myNext ? { id: myNext.id.toString(), title: myNext.title, scheduledAt: myNext.scheduledAt, startWhenFull: myNext.startWhenFull, status: myNext.status } : null,
      riot: riotInfo,
    };
  }

  /** 홈 TOP 5: 협곡 내전 기록만 센다 (칼바람 경기는 판수·승패에서 뺀다) */
  private async riftTop5() {
    const where = { result: { not: null }, match: { status: 'COMPLETED' as const, mapType: 'SUMMONERS_RIFT' } };
    const [games, wins] = await Promise.all([
      this.prisma.matchParticipant.groupBy({ by: ['userId'], where, _count: { _all: true } }),
      this.prisma.matchParticipant.groupBy({ by: ['userId'], where: { ...where, result: 'WIN' as const }, _count: { _all: true } }),
    ]);
    const g = new Map(games.map((r) => [r.userId.toString(), r._count._all]));
    const w = new Map(wins.map((r) => [r.userId.toString(), r._count._all]));
    const ids = [...g.entries()].filter(([, n]) => n >= config.rankingMinGames).map(([id]) => BigInt(id));
    if (!ids.length) return [];
    const users = await this.prisma.user.findMany({ where: { status: 'ACTIVE', id: { in: ids } }, select: { id: true, nickname: true, mmr: true } });
    return users
      .map((u) => ({ id: u.id.toString(), nickname: u.nickname, mmr: u.mmr, games: g.get(u.id.toString()) ?? 0, wins: w.get(u.id.toString()) ?? 0 }))
      .sort((a, b) => b.mmr - a.mmr || b.wins - a.wins)
      .slice(0, 5)
      .map((u, i) => ({ rank: i + 1, ...u }));
  }

  /** 정기 확인(5분마다)으로 캐시된 관전 정보에서 지금 게임 중인 회원만 고른다. 여기서는 라이엇을 새로 부르지 않는다. */
  /** 홈을 연 본인은 5분 주기를 기다리지 않고 1분마다 바로 확인 */
  private async checkSelf(me: User) {
    if (!me?.riotPuuid) return;
    const key = `spectator:${me.riotPuuid}`;
    const row = await this.prisma.riotCache.findUnique({ where: { cacheKey: key }, select: { updatedAt: true } });
    if (row && Date.now() - row.updatedAt.getTime() < 60_000) return;
    await this.cache.invalidate(key);
    try {
      await this.riot.activeGame(me.riotPuuid, 6 * 60);
    } catch (e) {
      const fixed = this.refresh.isStalePuuid(e) ? await this.refresh.repairPuuid(me.id) : null;
      if (fixed) await this.riot.activeGame(fixed, 6 * 60);
    }
  }

  private async liveMembers() {
    const users = await this.prisma.user.findMany({ where: { status: 'ACTIVE', riotPuuid: { not: null } }, select: { id: true, nickname: true, riotPuuid: true } });
    const out: any[] = [];
    for (const u of users) {
      const c = await this.cache.read<any>(`spectator:${u.riotPuuid}`);
      if (c.hit && c.value) {
        const g = await this.riot.describeLiveGame(c.value, u.riotPuuid!);
        out.push({ userId: u.id.toString(), nickname: u.nickname, queueName: g?.queueName, champion: g?.champion, startedAt: g?.startedAt, gameId: g?.gameId ?? null, teamId: g?.teamId ?? null });
      }
    }
    return out;
  }

  /** 챔피언 목록 (화면에서 초상화·이름 찾기용) */
  @Get('champions')
  async champions() {
    const map = await this.dd.champions();
    const seen = new Set<string>();
    const list = [];
    for (const c of map.values()) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      list.push(c);
    }
    return { version: await this.dd.version(), champions: list.sort((a, b) => a.name.localeCompare(b.name, 'ko')) };
  }
}
