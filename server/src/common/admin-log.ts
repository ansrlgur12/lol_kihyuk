import type { Prisma, PrismaClient, User } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * 관리자 활동 로그를 남긴다 (누가·무엇을·어떻게).
 * 로그를 못 남겨도 원래 작업은 그대로 끝나게, 실패는 무시한다. 트랜잭션 밖에서 부른다.
 */
export async function adminLog(db: Db, actor: Pick<User, 'id'>, action: string, detail: string) {
  try {
    await db.adminLog.create({ data: { actorId: actor.id, action: action.slice(0, 40), detail: detail.slice(0, 1000) } });
  } catch {
    // 무시
  }
}
