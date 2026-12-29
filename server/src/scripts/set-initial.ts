/**
 * 회원의 처음 레이팅 바로잡기. 처음 점수부터 모든 레이팅 기록을 같은 만큼 옮긴다 (경기마다 얻고 잃은 점수는 그대로).
 * 사용(server 폴더):
 *   npm run set:initial                         언랭으로 처음 점수를 받은 회원 목록 (처음 점수·지금 점수·판수)
 *   npm run set:initial -- "이름#태그" 500      그 회원의 처음 점수를 500으로
 */
import { PrismaClient } from '@prisma/client';

async function main() {
  const prisma = new PrismaClient();
  const [riotId, scoreText] = process.argv.slice(2);
  try {
    if (!riotId) {
      const rows = await prisma.mmrHistory.findMany({ where: { type: 'INITIAL', reason: { contains: '언랭' } }, include: { user: true }, orderBy: { id: 'asc' } });
      for (const h of rows) console.log(`${h.user.nickname}  처음 ${h.mmrAfter}  지금 ${h.user.mmr}  판수 ${h.user.games}  최고 ${h.user.peakTier ?? '-'} ${h.user.peakRank ?? ''}`);
      console.log(`언랭 처음 점수 회원 ${rows.length}명`);
      return;
    }
    const score = Number(scoreText);
    if (!Number.isInteger(score) || score < 100 || score > 5000) throw new Error('점수를 100~5000 사이 숫자로 적어 주세요');
    const [name, tag] = riotId.split('#');
    const u = await prisma.user.findFirst({ where: { riotGameName: name.trim(), ...(tag ? { riotTagLine: tag.trim() } : {}) } });
    if (!u) throw new Error(`회원을 찾지 못했어요: ${riotId}`);
    const init = await prisma.mmrHistory.findFirst({ where: { userId: u.id, type: 'INITIAL' }, orderBy: { id: 'asc' } });
    const from = init ? init.mmrAfter : u.mmr - 0;
    const shift = score - from;
    if (shift === 0) {
      console.log(`${u.nickname}: 이미 처음 점수가 ${score}이에요`);
      return;
    }
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE mmr_history SET mmr_before = mmr_before + ${shift}, mmr_after = mmr_after + ${shift} WHERE user_id = ${u.id}`;
      await tx.$executeRaw`UPDATE match_participants SET mmr_before = mmr_before + ${shift} WHERE user_id = ${u.id} AND mmr_before IS NOT NULL`;
      await tx.user.update({ where: { id: u.id }, data: { mmr: { increment: shift } } });
    });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { mmr: true } });
    console.log(`${u.nickname}: 처음 점수 ${from} → ${score}, 지금 ${after.mmr - shift} → ${after.mmr} (${shift > 0 ? '+' : ''}${shift})`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
