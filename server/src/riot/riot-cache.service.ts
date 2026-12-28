import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const NULL_MARK = '__null__';

/** 라이엇·Data Dragon 응답을 riot_cache 테이블에 저장해 호출 제한을 아낀다. */
@Injectable()
export class RiotCacheService {
  private readonly log = new Logger('RiotCache');
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(private readonly prisma: PrismaService) {}

  async read<T>(key: string, allowExpired = false): Promise<{ hit: boolean; value: T | null }> {
    const row = await this.prisma.riotCache.findUnique({ where: { cacheKey: key } });
    if (!row || (!allowExpired && row.expiresAt < new Date())) return { hit: false, value: null };
    return { hit: true, value: row.payload === NULL_MARK ? null : (JSON.parse(row.payload) as T) };
  }

  async write(key: string, value: unknown, ttlSec: number): Promise<void> {
    const payload = value === null || value === undefined ? NULL_MARK : JSON.stringify(value);
    const expiresAt = new Date(Date.now() + ttlSec * 1000);
    await this.prisma.riotCache.upsert({
      where: { cacheKey: key },
      create: { cacheKey: key, payload, expiresAt },
      update: { payload, expiresAt },
    });
  }

  /**
   * 캐시에 있으면 그 값을, 없으면 fn을 불러 저장한다.
   * fn이 실패하면 만료된 값이라도 있으면 그걸 돌려준다(라이엇 장애 때 화면이 비지 않게).
   */
  async remember<T>(key: string, ttlSec: number, fn: () => Promise<T | null>, nullTtlSec = Math.min(ttlSec, 300)): Promise<T | null> {
    const cached = await this.read<T>(key);
    if (cached.hit) return cached.value;
    const running = this.inflight.get(key);
    if (running) return running as Promise<T | null>;
    const p = (async () => {
      try {
        const value = await fn();
        await this.write(key, value, value === null ? nullTtlSec : ttlSec);
        return value;
      } catch (e) {
        const stale = await this.read<T>(key, true);
        if (stale.hit) {
          this.log.warn(`${key}: 새로 가져오지 못해 예전 값을 씁니다 (${(e as Error).message})`);
          return stale.value;
        }
        throw e;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p);
    return p;
  }

  async invalidate(prefix: string): Promise<void> {
    await this.prisma.riotCache.deleteMany({ where: { cacheKey: { startsWith: prefix } } });
  }

  async cleanup(): Promise<number> {
    // 경기 상세처럼 오래 두는 값은 만료 뒤 7일까지 남겨 장애 때 예비로 쓴다.
    const res = await this.prisma.riotCache.deleteMany({
      where: { expiresAt: { lt: new Date(Date.now() - 7 * 24 * 3600 * 1000) } },
    });
    return res.count;
  }
}
