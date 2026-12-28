import type { Position, Prisma, PrismaClient, User } from '@prisma/client';
import { riotIdKey } from '../domain/replay';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * 게스트로 뛴 경기 기록을 회원 전적에 붙인다 (같은 PUUID, PUUID가 없으면 같은 라이엇 ID).
 * 승패·KDA·챔피언만 붙이고 내전레이팅은 바꾸지 않는다.
 */
export async function claimGuestPlays(db: Db, user: Pick<User, 'id' | 'riotPuuid' | 'riotGameName' | 'riotTagLine'>) {
  const key = riotIdKey(user.riotGameName, user.riotTagLine);
  const plays = await db.guestPlay.findMany({
    where: {
      claimedById: null,
      OR: [...(user.riotPuuid ? [{ puuid: user.riotPuuid }] : []), { puuid: null, riotKey: key }],
    },
  });
  let n = 0;
  for (const g of plays) {
    const exists = await db.matchParticipant.findUnique({ where: { matchId_userId: { matchId: g.matchId, userId: user.id } } });
    if (exists) continue;
    await db.matchParticipant.create({
      data: {
        matchId: g.matchId,
        userId: user.id,
        entryStatus: 'JOINED',
        team: g.team,
        position: (g.riotPosition as Position) || null,
        result: g.win ? 'WIN' : 'LOSS',
        mmrDelta: 0,
        championKey: g.championKey,
        riotPosition: g.riotPosition,
        kills: g.kills,
        deaths: g.deaths,
        assists: g.assists,
      },
    });
    await db.user.update({
      where: { id: user.id },
      data: { games: { increment: 1 }, wins: { increment: g.win ? 1 : 0 }, losses: { increment: g.win ? 0 : 1 } },
    });
    await db.guestPlay.update({ where: { id: g.id }, data: { claimedById: user.id, claimedAt: new Date() } });
    n++;
  }
  return n;
}
