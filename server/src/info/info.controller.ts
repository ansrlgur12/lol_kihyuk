import { Controller, Get } from '@nestjs/common';
import type { User } from '@prisma/client';
import { CurrentUser, Public } from '../common/auth';
import { parseChampionChanges, unwrapNextData, verdict } from '../domain/patch-notes';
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
  ) {}

  /** 현재 패치 버전의 공식 패치노트(챔피언 변경)를 상향·하향·조정으로 나눠 준다 */
  @Public()
  @Get('patch-notes')
  async patchNotes() {
    const version = await this.dd.version(); // 16.24.1
    const [major, minor] = version.split('.').map(Number);
    const patch = `${major + 10}.${minor}`;
    const data = await this.cache.remember<any>(`patchnotes:v2:${patch}`, 6 * 3600, () => this.loadPatchNotes(major + 10, minor), 600);
    if (!data) return { patch, url: null, champions: [], error: '패치노트를 불러오지 못했어요.' };
    const champs = await this.dd.champions();
    const byName = new Map<string, any>();
    for (const c of champs.values()) byName.set(c.name.replace(/\s/g, ''), c);
    const champions = await Promise.all(
      (data.champions as any[]).map(async (c) => {
        const info = byName.get(String(c.name).replace(/\s/g, ''));
        const spells = info ? await this.dd.championSpells(info.id) : null;
        return {
          name: c.name,
          image: info?.image ?? null,
          verdict: verdict(c),
          summary: c.summary,
          abilities: c.abilities.map((a: any) => {
            const icon = a.slot === 'P' ? spells?.passive : a.slot ? spells?.spells.find((s) => s.key === a.slot) : null;
            return { ...a, image: icon?.image || null };
          }),
        };
      }),
    );
    return { patch: data.patch, url: data.url, champions };
  }

  private async loadPatchNotes(year: number, minor: number) {
    const base = 'https://www.leagueoflegends.com/ko-kr/news/game-updates/';
    const candidates = [`patch-${year}-${String(minor).padStart(2, '0')}-notes/`, `patch-${year}-${minor}-notes/`];
    const get = async (url: string) => {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JUYEOP.LOL)', 'Accept-Language': 'ko-KR,ko;q=0.9' }, signal: AbortSignal.timeout(15000) });
      return res.ok ? res.text() : null;
    };
    const tryUrl = async (url: string) => {
      const html = await get(url).catch(() => null);
      if (!html) return null;
      let champions = parseChampionChanges(html);
      if (!champions.length) champions = parseChampionChanges(unwrapNextData(html));
      return champions.length ? { url, champions } : null;
    };
    for (const c of [...new Set(candidates)]) {
      const r = await tryUrl(base + c);
      if (r) return { patch: `${year}.${minor}`, ...r };
    }
    // 이름이 다르면 패치노트 목록의 가장 최근 글
    const list = await get('https://www.leagueoflegends.com/ko-kr/news/tags/patch-notes/').catch(() => null);
    const href = list?.match(/\/ko-kr\/news\/game-updates\/(patch-[a-z0-9-]+-notes)\/?/i)?.[1];
    if (href) {
      const r = await tryUrl(`${base}${href}/`);
      const m = href.match(/patch-(\d+)-(\d+)/);
      if (r) return { patch: m ? `${m[1]}.${Number(m[2])}` : href, ...r };
    }
    return null;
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
