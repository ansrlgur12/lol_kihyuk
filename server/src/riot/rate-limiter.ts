/** 라이엇 API 호출 제한 (기본: 1초에 20회, 2분에 100회, 라우팅 값마다 따로) */
export class WindowRateLimiter {
  private readonly windows: { limit: number; ms: number; stamps: number[] }[];
  private chain: Promise<void> = Promise.resolve();

  constructor(spec: string) {
    this.windows = spec
      .split(',')
      .map((part) => part.trim().split(':').map(Number))
      .filter(([limit, sec]) => limit > 0 && sec > 0)
      .map(([limit, sec]) => ({ limit, ms: sec * 1000, stamps: [] as number[] }));
  }

  /** 순서대로 줄을 세워서, 한도 안에 들어올 때까지 기다린 뒤 돌려준다. */
  acquire(): Promise<void> {
    const next = this.chain.then(() => this.waitTurn());
    this.chain = next.catch(() => undefined);
    return next;
  }

  /** 429를 받았을 때 그 시간만큼 모든 호출을 멈춘다. */
  pause(ms: number): void {
    const until = Date.now() + ms;
    for (const w of this.windows) {
      w.stamps = Array(w.limit).fill(until - w.ms);
    }
  }

  usage(): { limit: number; seconds: number; used: number }[] {
    const now = Date.now();
    return this.windows.map((w) => ({
      limit: w.limit,
      seconds: w.ms / 1000,
      used: w.stamps.filter((t) => now - t < w.ms).length,
    }));
  }

  private async waitTurn(): Promise<void> {
    for (;;) {
      const now = Date.now();
      let wait = 0;
      for (const w of this.windows) {
        w.stamps = w.stamps.filter((t) => now - t < w.ms);
        if (w.stamps.length >= w.limit) wait = Math.max(wait, w.stamps[0] + w.ms - now + 5);
      }
      if (wait <= 0) {
        for (const w of this.windows) w.stamps.push(now);
        return;
      }
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}
