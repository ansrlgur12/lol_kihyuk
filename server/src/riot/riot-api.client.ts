import { Injectable, Logger } from '@nestjs/common';
import { config } from '../common/config';
import { WindowRateLimiter } from './rate-limiter';

export class RiotApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export class RiotKeyMissingError extends Error {
  constructor() {
    super('RIOT_API_KEY가 설정되지 않았어요');
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT';
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  /** 404를 오류 대신 null로 돌려준다 */
  nullOn404?: boolean;
}

/** 라이엇 공식 API 호출기. 키는 환경 변수 RIOT_API_KEY에서만 읽는다. */
@Injectable()
export class RiotApiClient {
  private readonly log = new Logger('RiotApi');
  private readonly limiters = new Map<string, WindowRateLimiter>();

  get enabled(): boolean {
    return !!config.riot.apiKey;
  }

  limiterUsage() {
    return [...this.limiters.entries()].map(([route, l]) => ({ route, windows: l.usage() }));
  }

  private limiter(route: string): WindowRateLimiter {
    let l = this.limiters.get(route);
    if (!l) {
      l = new WindowRateLimiter(config.riot.rateLimits);
      this.limiters.set(route, l);
    }
    return l;
  }

  private baseUrl(route: string): string {
    if (config.riot.testBaseUrl) return `${config.riot.testBaseUrl.replace(/\/$/, '')}/${route}`;
    return `https://${route}.api.riotgames.com`;
  }

  /** route: kr, asia, americas 같은 라우팅 값 */
  async request<T>(route: string, path: string, opts: RequestOptions = {}): Promise<T | null> {
    if (!this.enabled) throw new RiotKeyMissingError();
    const url = new URL(this.baseUrl(route) + path);
    for (const [k, v] of Object.entries(opts.query || {})) if (v !== undefined) url.searchParams.set(k, String(v));

    for (let attempt = 0; attempt < 3; attempt++) {
      await this.limiter(route).acquire();
      let res: Response;
      try {
        res = await fetch(url, {
          method: opts.method || 'GET',
          headers: {
            'X-Riot-Token': config.riot.apiKey,
            Accept: 'application/json',
            ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
          signal: AbortSignal.timeout(10_000),
        });
      } catch (e) {
        if (attempt < 2) continue;
        throw new RiotApiError(0, `라이엇 서버에 연결하지 못했어요 (${(e as Error).message})`);
      }

      if (res.status === 404 && opts.nullOn404) return null;
      if (res.status === 429) {
        const retry = Math.min(Number(res.headers.get('Retry-After')) || 2, 30);
        this.log.warn(`429 ${route}${path} → ${retry}초 대기`);
        this.limiter(route).pause(retry * 1000);
        if (attempt < 2) continue;
      }
      if (res.status >= 500 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new RiotApiError(res.status, `라이엇 API 오류 ${res.status} (${path}) ${text.slice(0, 200)}`);
      }
      const text = await res.text();
      return (text ? JSON.parse(text) : null) as T;
    }
    throw new RiotApiError(429, '라이엇 API 호출 제한에 걸렸어요');
  }
}
