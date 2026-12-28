import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { parseChampionChanges, PatchChampion, unwrapNextData } from '../domain/patch-notes';
import { DdragonService } from '../riot/ddragon.service';
import { RiotCacheService } from '../riot/riot-cache.service';

export interface PatchNotesData {
  patch: string; // 26.24
  url: string;
  publishedAt: string | null; // 라이엇이 글을 올린 시각
  fetchedAt: string; // 우리가 마지막으로 읽은 시각
  champions: PatchChampion[];
}

const KEY = 'patchnotes:latest';
const BASE = 'https://www.leagueoflegends.com/ko-kr/news/game-updates/';
const LIST = 'https://www.leagueoflegends.com/ko-kr/news/tags/patch-notes/';

/** 라이엇 공식 패치노트를 3시간마다 확인해서 가장 최신 패치를 저장해 둔다 */
@Injectable()
export class PatchNotesService implements OnApplicationBootstrap {
  private readonly log = new Logger('PatchNotes');
  private running: Promise<PatchNotesData | null> | null = null;

  constructor(
    private readonly cache: RiotCacheService,
    private readonly dd: DdragonService,
  ) {}

  onApplicationBootstrap() {
    setTimeout(() => this.refresh().catch(() => undefined), 10_000);
  }

  @Cron('0 7 */3 * * *')
  async scheduled() {
    await this.refresh().catch(() => undefined);
  }

  async latest(): Promise<PatchNotesData | null> {
    const saved = await this.cache.read<PatchNotesData>(KEY, true);
    if (saved.value) return saved.value;
    return this.refresh();
  }

  refresh(): Promise<PatchNotesData | null> {
    if (!this.running) this.running = this.doRefresh().finally(() => (this.running = null));
    return this.running;
  }

  private async get(url: string) {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JUYEOP.LOL)', 'Accept-Language': 'ko-KR,ko;q=0.9' },
      signal: AbortSignal.timeout(15000),
    });
    return res.ok ? res.text() : null;
  }

  /** 패치노트 목록 + 데이터 드래곤 버전으로 가능한 주소를 최신 순으로 */
  private async candidates(): Promise<{ patch: string; url: string }[]> {
    const found = new Map<string, { patch: string; url: string; order: number }>();
    const add = (year: number, minor: number, slug: string) => {
      const url = `${BASE}${slug}/`;
      if (!found.has(url)) found.set(url, { patch: `${year}.${minor}`, url, order: year * 100 + minor });
    };
    const list = await this.get(LIST).catch(() => null);
    if (list) {
      const re = /\/news\/game-updates\/((?:league-of-legends-)?patch-(\d{2})-(\d{1,2})-notes)/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(list))) add(Number(m[2]), Number(m[3]), m[1].toLowerCase());
    }
    const [major, minor] = (await this.dd.version()).split('.').map(Number);
    if (major && minor) {
      const y = major + 10;
      for (const mm of [String(minor), String(minor).padStart(2, '0')]) {
        add(y, minor, `league-of-legends-patch-${y}-${mm}-notes`);
        add(y, minor, `patch-${y}-${mm}-notes`);
      }
    }
    return [...found.values()].sort((a, b) => b.order - a.order);
  }

  private publishedAt(html: string): string | null {
    const pats = [
      /property="article:published_time"\s+content="([^"]+)"/i,
      /<time[^>]*datetime="([^"]+)"/i,
      /"(?:datePublished|date|publishedAt)"\s*:\s*"(\d{4}-\d{2}-\d{2}T[^"]+)"/i,
    ];
    for (const p of pats) {
      const m = html.match(p);
      if (m && !Number.isNaN(Date.parse(m[1]))) return new Date(m[1]).toISOString();
    }
    return null;
  }

  private async doRefresh(): Promise<PatchNotesData | null> {
    try {
      for (const c of await this.candidates()) {
        const html = await this.get(c.url).catch(() => null);
        if (!html) continue;
        let champions = parseChampionChanges(html);
        if (!champions.length) champions = parseChampionChanges(unwrapNextData(html));
        if (!champions.length) continue;
        const data: PatchNotesData = { patch: c.patch, url: c.url, publishedAt: this.publishedAt(html), fetchedAt: new Date().toISOString(), champions };
        await this.cache.write(KEY, data, 365 * 24 * 3600);
        this.log.log(`${data.patch} 패치노트 저장 (챔피언 ${champions.length}명)`);
        return data;
      }
      this.log.warn('패치노트를 찾지 못했어요');
    } catch (e) {
      this.log.warn(`패치노트를 불러오지 못했어요: ${(e as Error).message}`);
    }
    const saved = await this.cache.read<PatchNotesData>(KEY, true);
    return saved.value;
  }
}
