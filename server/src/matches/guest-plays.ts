import type { Position, Prisma, PrismaClient, User } from '@prisma/client';
import { riotIdKey } from '../domain/replay';
import { mmrDelta } from '../domain/mmr';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * 게스트로 뛴 경기 기록을 회원 전적에 붙인다 (같은 PUUID 또는 같은 라이엇 ID).
 * 리플레이의 PUUID는 우리 API 키로 받은 PUUID와 다를 수 있어서 라이엇 ID로도 찾는다.
 * 승패·KDA·챔피언을 붙이고, 레이팅을 반영한 협곡 경기면 내전레이팅도 반영한다(2026-12-28 Moon "레이팅도 반영").
 */
type ClaimUser = Pick<User, 'id' | 'riotPuuid' | 'riotGameName' | 'riotTagLine' | 'mainPosition'>;

/** 그 경기가 레이팅을 반영한 협곡 경기인지 (지난 경기 등록에서 "레이팅 반영"을 끈 경기·칼바람은 제외) */
async function ratedMatch(db: Db, matchId: bigint) {
  const m = await db.match.findUnique({ where: { id: matchId }, select: { mapType: true, completedAt: true, scheduledAt: true } });
  if (!m || m.mapType !== 'SUMMONERS_RIFT') return null;
  const rated = await db.matchParticipant.count({ where: { matchId, mmrDelta: { not: 0 } } });
  return rated ? { at: m.completedAt ?? m.scheduledAt ?? new Date() } : null;
}

/** 붙인 게스트 기록에 레이팅을 반영한다 */
async function applyGuestRating(db: Db, user: ClaimUser, matchId: bigint, win: boolean, position: string | null) {
  const rated = await ratedMatch(db, matchId);
  if (!rated) return;
  const done = await db.mmrHistory.count({ where: { userId: user.id, matchId, type: 'MATCH' } });
  if (done) return;
  const delta = mmrDelta(win, position as any, user.mainPosition as any);
  const cur = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { mmr: true } });
  await db.matchParticipant.update({ where: { matchId_userId: { matchId, userId: user.id } }, data: { mmrDelta: delta, mmrBefore: cur.mmr } });
  await db.user.update({ where: { id: user.id }, data: { mmr: cur.mmr + delta } });
  await db.mmrHistory.create({
    // 가입(초기 점수) 뒤에 들어온 기록이라 지금 시각으로 남겨 그래프가 초기 점수 다음에 이어지게 한다
    data: { userId: user.id, matchId, type: 'MATCH', mmrBefore: cur.mmr, mmrAfter: cur.mmr + delta, delta, reason: '게스트 기록 연결' },
  });
}

export async function claimGuestPlays(db: Db, user: ClaimUser) {
  const key = riotIdKey(user.riotGameName, user.riotTagLine);
  const plays = await db.guestPlay.findMany({
    where: {
      claimedById: null,
      OR: [...(user.riotPuuid ? [{ puuid: user.riotPuuid }] : []), { riotKey: key }],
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
    await applyGuestRating(db, user, g.matchId, g.win, g.riotPosition);
    n++;
  }
  // 예전에 레이팅 없이 붙은 게스트 기록도 레이팅 반영
  const earlier = await db.guestPlay.findMany({ where: { claimedById: user.id }, select: { matchId: true, win: true, riotPosition: true } });
  for (const g of earlier) {
    const p = await db.matchParticipant.findUnique({ where: { matchId_userId: { matchId: g.matchId, userId: user.id } }, select: { mmrDelta: true } });
    if (p && !p.mmrDelta) await applyGuestRating(db, user, g.matchId, g.win, g.riotPosition);
  }
  return n;
}

/** 모든 활동 회원에게 아직 안 붙은 게스트 기록을 붙인다 (서버 시작·매일 새벽) */
export async function claimAllGuestPlays(db: PrismaClient) {
  const users = await db.user.findMany({ where: { status: 'ACTIVE', isBot: false }, select: { id: true, riotPuuid: true, riotGameName: true, riotTagLine: true, mainPosition: true } });
  let n = 0;
  for (const u of users) n += await db.$transaction((tx) => claimGuestPlays(tx, u));
  return n;
}

/** 게스트 기록 연결 레이팅 기록이 초기 점수보다 앞선 시각으로 남은 것을 초기 점수 바로 뒤로 옮긴다 */
export async function fixGuestRatingTimes(db: PrismaClient) {
  const rows = await db.mmrHistory.findMany({ where: { reason: '게스트 기록 연결' }, orderBy: [{ userId: 'asc' }, { id: 'asc' }] });
  let n = 0;
  const byUser = new Map<string, typeof rows>();
  for (const r of rows) byUser.set(r.userId.toString(), [...(byUser.get(r.userId.toString()) || []), r]);
  for (const [, list] of byUser) {
    const initial = await db.mmrHistory.findFirst({ where: { userId: list[0].userId, type: 'INITIAL' }, orderBy: { createdAt: 'desc' } });
    if (!initial) continue;
    let t = initial.createdAt.getTime();
    for (const r of list) {
      if (r.createdAt.getTime() > t) {
        t = r.createdAt.getTime();
        continue;
      }
      t += 1000;
      await db.mmrHistory.update({ where: { id: r.id }, data: { createdAt: new Date(t) } });
      n++;
    }
  }
  return n;
}
