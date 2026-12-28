import { HttpException, HttpStatus } from '@nestjs/common';

/** 간단한 메모리 호출 제한 (로그인 실패, 라이엇 ID 미리 조회 남용 방지) */
export class SimpleRateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private readonly limit: number, private readonly windowMs: number) {}

  check(key: string, message = '잠시 후 다시 시도해 주세요'): void {
    const now = Date.now();
    const list = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.limit) {
      this.hits.set(key, list);
      throw new HttpException({ code: 'TOO_MANY', message }, HttpStatus.TOO_MANY_REQUESTS);
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 5000) this.hits.clear();
  }

  reset(key: string): void {
    this.hits.delete(key);
  }
}
