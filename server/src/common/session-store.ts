import session from 'express-session';
import type { PrismaClient } from '@prisma/client';

/** express-session 저장소를 MySQL(sessions 테이블)에 둔다. 서버를 재시작해도 로그인이 유지된다. */
export class PrismaSessionStore extends session.Store {
  constructor(private readonly prisma: PrismaClient, private readonly defaultTtlMs = 1000 * 60 * 60 * 24 * 14) {
    super();
    setInterval(() => {
      this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => undefined);
    }, 1000 * 60 * 30).unref();
  }

  private expiry(sess: session.SessionData): Date {
    const exp = sess.cookie?.expires ? new Date(sess.cookie.expires) : null;
    return exp && !isNaN(exp.getTime()) ? exp : new Date(Date.now() + this.defaultTtlMs);
  }

  get(sid: string, cb: (err: any, session?: session.SessionData | null) => void): void {
    this.prisma.session
      .findUnique({ where: { sid } })
      .then((row) => {
        if (!row || row.expiresAt < new Date()) return cb(null, null);
        cb(null, JSON.parse(row.data));
      })
      .catch((e) => cb(e));
  }

  set(sid: string, sess: session.SessionData, cb?: (err?: any) => void): void {
    const data = JSON.stringify(sess);
    const expiresAt = this.expiry(sess);
    this.prisma.session
      .upsert({ where: { sid }, create: { sid, data, expiresAt }, update: { data, expiresAt } })
      .then(() => cb?.())
      .catch((e) => cb?.(e));
  }

  destroy(sid: string, cb?: (err?: any) => void): void {
    this.prisma.session
      .deleteMany({ where: { sid } })
      .then(() => cb?.())
      .catch((e) => cb?.(e));
  }

  touch(sid: string, sess: session.SessionData, cb?: (err?: any) => void): void {
    this.prisma.session
      .updateMany({ where: { sid }, data: { expiresAt: this.expiry(sess) } })
      .then(() => cb?.())
      .catch((e) => cb?.(e));
  }
}

declare module 'express-session' {
  interface SessionData {
    userId?: string;
  }
}
