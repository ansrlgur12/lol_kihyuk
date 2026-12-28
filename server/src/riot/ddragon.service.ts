import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { config } from '../common/config';
import { RiotCacheService } from './riot-cache.service';

/**
 * Data Dragon (라이엇이 제공하는 정적 데이터·이미지).
 * 버전은 하루 몇 번만 받아 두고, 이미지는 ddragon 주소를 그대로 쓴다.
 * https://ddragon.leagueoflegends.com/cdn/{version}/img/champion/{id}.png
 */
const DDRAGON = 'https://ddragon.leagueoflegends.com';

export interface ChampionInfo {
  id: string; // Aatrox
  key: string; // "266"
  name: string; // 아트록스
  title: string;
  tags: string[];
  image: string;
}

export interface SimpleAsset {
  id: string;
  name: string;
  image: string;
  description?: string;
  /** 아이템만: 상위 아이템, 가격, 태그 (완성 아이템 판별용) */
  into?: string[];
  gold?: number;
  tags?: string[];
}

export interface ChampionSpells {
  passive: SimpleAsset | null;
  spells: (SimpleAsset & { key: 'Q' | 'W' | 'E' | 'R' })[];
}

const QUEUE_KO: Record<number, string> = {
  0: '사용자 설정',
  400: '일반 (드래프트)',
  420: '솔로 랭크',
  430: '일반 (블라인드)',
  440: '자유 랭크',
  450: '칼바람 나락',
  480: '빠른 대전',
  490: '빠른 대전',
  700: '격전',
  720: '격전 칼바람',
  830: 'AI 대전 (입문)',
  840: 'AI 대전 (초보)',
  850: 'AI 대전 (중급)',
  870: 'AI 대전 (입문)',
  880: 'AI 대전 (초보)',
  890: 'AI 대전 (중급)',
  900: 'U.R.F.',
  1020: '단일 챔피언',
  1300: '돌격! 넥서스',
  1700: '아레나',
  1710: '아레나',
  1900: 'U.R.F.',
  2400: '칼바람 나락: 무작위',
};

/** 마지막으로 알아낸 Data Dragon 버전 (회원 목록 등에서 프로필 아이콘 주소를 만들 때) */
export let knownDdragonVersion: string | null = null;
export function profileIconUrl(id: number | null | undefined) {
  return id != null && knownDdragonVersion ? `https://ddragon.leagueoflegends.com/cdn/${knownDdragonVersion}/img/profileicon/${id}.png` : null;
}

@Injectable()
export class DdragonService implements OnModuleInit {
  private readonly log = new Logger('DataDragon');
  private mem: { version?: string; at?: number; champs?: Map<string, ChampionInfo>; champsVersion?: string } = {};

  constructor(private readonly cache: RiotCacheService) {}

  /** 서버를 켜자마자 버전을 알아 둔다 (회원 목록 프로필 아이콘 주소에 필요) */
  onModuleInit() {
    this.version().catch(() => null);
  }

  private failedAt = new Map<string, number>();

  private async getJson<T>(url: string): Promise<T> {
    // 실패한 주소는 1분 동안 다시 부르지 않는다 (장애 때 같은 요청이 몰리지 않게)
    const failed = this.failedAt.get(url);
    if (failed && Date.now() - failed < 60_000) throw Object.assign(new Error('Data Dragon 잠시 실패 상태'), { quiet: true });
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`Data Dragon ${res.status} ${url}`);
      const json = (await res.json()) as T;
      this.failedAt.delete(url);
      return json;
    } catch (e) {
      this.failedAt.set(url, Date.now());
      throw e;
    }
  }

  async version(): Promise<string> {
    if (this.mem.version && this.mem.at && Date.now() - this.mem.at < 3600_000) return this.mem.version;
    try {
      const v = await this.cache.remember<string>('ddragon:version', 6 * 3600, async () => {
        const list = await this.getJson<string[]>(`${DDRAGON}/api/versions.json`);
        return list[0];
      });
      this.mem.version = v || this.mem.version;
      if (this.mem.version) knownDdragonVersion = this.mem.version;
      this.mem.at = Date.now();
    } catch (e) {
      if (!(e as any).quiet) this.log.warn(`버전을 가져오지 못했어요: ${(e as Error).message}`);
      this.mem.at = Date.now() - 3540_000; // 1분 뒤 다시 시도
    }
    return this.mem.version || '15.1.1';
  }

  private async dataFile<T>(name: string): Promise<T | null> {
    const v = await this.version();
    const lang = config.riot.ddragonLang;
    try {
      return await this.cache.remember<T>(`ddragon:${v}:${lang}:${name}`, 30 * 24 * 3600, () =>
        this.getJson<T>(`${DDRAGON}/cdn/${v}/data/${lang}/${name}.json`),
      );
    } catch (e) {
      if (!(e as any).quiet) this.log.warn(`${name}.json을 가져오지 못했어요: ${(e as Error).message}`);
      return null;
    }
  }

  championImage(v: string, id: string) {
    return `${DDRAGON}/cdn/${v}/img/champion/${encodeURIComponent(id)}.png`;
  }
  async profileIcon(iconId: number | string) {
    return `${DDRAGON}/cdn/${await this.version()}/img/profileicon/${iconId}.png`;
  }
  async itemImage(itemId: number) {
    return itemId ? `${DDRAGON}/cdn/${await this.version()}/img/item/${itemId}.png` : null;
  }

  /** 챔피언 목록. key(숫자 문자열)와 id(Aatrox) 둘 다로 찾을 수 있다. */
  async champions(): Promise<Map<string, ChampionInfo>> {
    const v = await this.version();
    if (this.mem.champs && this.mem.champsVersion === v) return this.mem.champs;
    const file = await this.dataFile<{ data: Record<string, any> }>('champion');
    const map = new Map<string, ChampionInfo>();
    for (const c of Object.values(file?.data || {})) {
      const info: ChampionInfo = {
        id: c.id,
        key: String(c.key),
        name: c.name,
        title: c.title,
        tags: c.tags || [],
        image: this.championImage(v, c.id),
      };
      map.set(info.id, info);
      map.set(info.key, info);
    }
    if (map.size) {
      this.mem.champs = map;
      this.mem.champsVersion = v;
    }
    return map;
  }

  /** championName(match-v5) 또는 championId(숫자)로 챔피언 정보를 찾는다. 없으면 이름만 채운다. */
  async champion(idOrKey: string | number | null | undefined): Promise<ChampionInfo | null> {
    if (idOrKey === null || idOrKey === undefined || idOrKey === '') return null;
    const map = await this.champions();
    const found = map.get(String(idOrKey));
    if (found) return found;
    const v = await this.version();
    const id = String(idOrKey);
    return { id, key: '', name: id, title: '', tags: [], image: this.championImage(v, id) };
  }

  async summonerSpells(): Promise<Map<string, SimpleAsset>> {
    const v = await this.version();
    const file = await this.dataFile<{ data: Record<string, any> }>('summoner');
    const map = new Map<string, SimpleAsset>();
    for (const s of Object.values(file?.data || {})) {
      map.set(String(s.key), { id: s.id, name: s.name, image: `${DDRAGON}/cdn/${v}/img/spell/${s.image?.full || s.id + '.png'}` });
    }
    return map;
  }

  async items(): Promise<Map<string, SimpleAsset>> {
    const v = await this.version();
    const file = await this.dataFile<{ data: Record<string, any> }>('item');
    const map = new Map<string, SimpleAsset>();
    for (const [id, it] of Object.entries(file?.data || {})) {
      map.set(id, {
        id,
        name: it.name,
        image: `${DDRAGON}/cdn/${v}/img/item/${id}.png`,
        description: it.plaintext,
        into: it.into || [],
        gold: it.gold?.total ?? 0,
        tags: it.tags || [],
      });
    }
    return map;
  }

  /** 룬 ID → 이름·아이콘 (핵심 룬과 보조 계열) */
  async runes(): Promise<Map<string, SimpleAsset>> {
    const file = await this.dataFile<any[]>('runesReforged');
    const map = new Map<string, SimpleAsset>();
    for (const style of file || []) {
      map.set(String(style.id), { id: String(style.id), name: style.name, image: `${DDRAGON}/cdn/img/${style.icon}` });
      for (const slot of style.slots || []) {
        for (const r of slot.runes || []) {
          map.set(String(r.id), { id: String(r.id), name: r.name, image: `${DDRAGON}/cdn/img/${r.icon}` });
        }
      }
    }
    return map;
  }

  /** 챔피언 스킬(Q·W·E·R)과 패시브 이름·아이콘 */
  async championSpells(championId: string): Promise<ChampionSpells> {
    const v = await this.version();
    const file = await this.dataFile<{ data: Record<string, any> }>(`champion/${championId}`);
    const c = file?.data?.[championId];
    const keys = ['Q', 'W', 'E', 'R'] as const;
    return {
      passive: c?.passive ? { id: 'P', name: c.passive.name, image: `${DDRAGON}/cdn/${v}/img/passive/${c.passive.image?.full}` } : null,
      spells: keys.map((key, i) => {
        const s = c?.spells?.[i];
        return { key, id: s?.id || key, name: s?.name || key, image: s ? `${DDRAGON}/cdn/${v}/img/spell/${s.image?.full}` : '' };
      }),
    };
  }

  queueName(queueId: number): string {
    return QUEUE_KO[queueId] || `큐 ${queueId}`;
  }
}
