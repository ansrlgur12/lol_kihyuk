import { Controller, Get } from '@nestjs/common';
import type { User } from '@prisma/client';
import { CurrentUser } from '../common/auth';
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

  @Get('dashboard')
  async dashboard(@CurrentUser() me: User) {
    const now = new Date();
    const [upcoming, recent, top, myNext, memberCount, totalMatches] = await Promise.all([
      this.prisma.match.findMany({
        where: { status: { in: ['OPEN', 'LOCKED'] } },
        orderBy: { scheduledAt: 'asc' },
        take: 5,
        include: { participants: { where: { entryStatus: 'JOINED' }, select: { userId: true } } },
      }),
      this.prisma.match.findMany({ where: { status: 'COMPLETED' }, orderBy: { completedAt: 'desc' }, take: 5 }),
      this.prisma.user.findMany({
        where: { status: 'ACTIVE', games: { gte: config.rankingMinGames } },
        orderBy: [{ mmr: 'desc' }, { wins: 'desc' }],
        take: 5,
      }),
      this.prisma.match.findFirst({
        where: { status: { in: ['OPEN', 'LOCKED'] }, participants: { some: { userId: me.id, entryStatus: { in: ['JOINED', 'WAITING'] } } } },
        orderBy: { scheduledAt: 'asc' },
      }),
      this.prisma.user.count({ where: { status: 'ACTIVE' } }),
      this.prisma.match.count({ where: { status: 'COMPLETED' } }),
    ]);

    const riotInfo: any = { enabled: this.riot.enabled, errors: [] as string[] };
    riotInfo.version = await this.dd.version();
    if (this.riot.enabled) {
      try {
        const rot = await this.riot.rotation();
        riotInfo.freeChampions = rot ? await Promise.all(rot.freeChampionIds.map((id) => this.dd.champion(id))) : [];
      } catch (e) {
        riotInfo.errors.push(`무료 챔피언: ${this.riot.describe(e)}`);
      }
      try {
        riotInfo.status = await this.riot.statusSummary();
      } catch (e) {
        riotInfo.errors.push(`서버 상태: ${this.riot.describe(e)}`);
      }
      riotInfo.liveMembers = await this.liveMembers();
    }

    return {
      now,
      memberCount,
      totalMatches,
      upcoming: upcoming.map((m) => ({ id: m.id.toString(), title: m.title, scheduledAt: m.scheduledAt, status: m.status, joined: m.participants.length })),
      recent: recent.map((m) => ({ id: m.id.toString(), title: m.title, scheduledAt: m.scheduledAt, winnerTeam: m.winnerTeam, blueMmrSum: m.blueMmrSum, redMmrSum: m.redMmrSum })),
      top: top.map((u, i) => ({ rank: i + 1, id: u.id.toString(), nickname: u.nickname, mmr: u.mmr, games: u.games, wins: u.wins })),
      myNext: myNext ? { id: myNext.id.toString(), title: myNext.title, scheduledAt: myNext.scheduledAt, status: myNext.status } : null,
      riot: riotInfo,
    };
  }

  /** 정기 확인(5분마다)으로 캐시된 관전 정보에서 지금 게임 중인 회원만 고른다. 여기서는 라이엇을 새로 부르지 않는다. */
  private async liveMembers() {
    const users = await this.prisma.user.findMany({ where: { status: 'ACTIVE', riotPuuid: { not: null } }, select: { id: true, nickname: true, riotPuuid: true } });
    const out: any[] = [];
    for (const u of users) {
      const c = await this.cache.read<any>(`spectator:${u.riotPuuid}`);
      if (c.hit && c.value) {
        const g = await this.riot.describeLiveGame(c.value, u.riotPuuid!);
        out.push({ userId: u.id.toString(), nickname: u.nickname, queueName: g?.queueName, champion: g?.champion, startedAt: g?.startedAt });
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
