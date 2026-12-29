/**
 * 언랭 처음 점수 1000 → 500 (2026-12-29 Moon)
 * 초기 점수를 언랭으로 받은 회원은 처음 점수부터 500점 기준으로 다시 계산하고,
 * 그 뒤 내전·게스트 기록 등 모든 레이팅 기록을 같은 만큼 옮긴다 (경기마다 얻고 잃은 점수는 그대로).
 * 승인 대기 중인 언랭 회원은 제안 점수만 다시 계산한다.
 * 여러 번 실행해도 한 번만 반영된다. 사용(server 폴더): npm run fix:unranked
 */
import { PrismaClient } from '@prisma/client';
import { blendedInitialMmr, DEFAULT_INITIAL_MMR } from '../domain/mmr';

const MARK = 'fix:unranked-500:';
const FAR = new Date('2099-12-31T00:00:00Z');

/** 예전 규칙(언랭 1000점)으로 계산한 처음 점수 */
function oldBlend(peak: { tier?: string | null; rank?: string | null; lp?: number | null }) {
  const cur = DEFAULT_INITIAL_MMR;
  if (!peak.tier) return cur;
  const p = blendedInitialMmr({ tier: peak.tier, rank: peak.rank, lp: peak.lp }, null);
  return Math.max(cur, Math.round((cur * 0.6 + p * 0.4) / 10) * 10);
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const initials = await prisma.mmrHistory.findMany({
      where: { type: 'INITIAL', reason: { contains: '언랭' } },
      include: { user: true },
      orderBy: { id: 'asc' },
    });
    let changed = 0;
    for (const h of initials) {
      const u = h.user;
      const key = MARK + u.id.toString();
      if (await prisma.riotCache.findUnique({ where: { cacheKey: key } })) continue;
      const peak = { tier: u.peakTier, rank: u.peakRank, lp: u.peakLp };
      // 예전 규칙(1000점 기준) 점수로 승인된 회원만 옮긴다. 새 규칙(500점)으로 이미 승인된 회원은 그대로 둔다
      const shift = h.mmrAfter === oldBlend(peak) ? blendedInitialMmr({ tier: null }, peak) - oldBlend(peak) : 0;
      await prisma.$transaction(async (tx) => {
        if (shift !== 0) {
          await tx.$executeRaw`UPDATE mmr_history SET mmr_before = mmr_before + ${shift}, mmr_after = mmr_after + ${shift} WHERE user_id = ${u.id}`;
          await tx.$executeRaw`UPDATE match_participants SET mmr_before = mmr_before + ${shift} WHERE user_id = ${u.id} AND mmr_before IS NOT NULL`;
          await tx.user.update({ where: { id: u.id }, data: { mmr: { increment: shift } } });
        }
        await tx.riotCache.create({ data: { cacheKey: key, payload: JSON.stringify({ shift, at: new Date() }), expiresAt: FAR } });
      });
      const after = await prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { mmr: true } });
      console.log(`${u.nickname}: 처음 점수 ${h.mmrAfter} → ${h.mmrAfter + shift}, 지금 ${after.mmr - shift} → ${after.mmr} (${shift > 0 ? '+' : ''}${shift})`);
      if (shift !== 0) changed++;
    }
    // 승인 대기 중인 언랭 회원은 제안 점수만 새 기준으로
    const pending = await prisma.user.findMany({ where: { status: { in: ['PENDING', 'REJECTED'] }, soloTier: null } });
    for (const u of pending) {
      const next = blendedInitialMmr({ tier: null }, { tier: u.peakTier, rank: u.peakRank, lp: u.peakLp });
      if (next !== u.mmr) {
        await prisma.user.update({ where: { id: u.id }, data: { mmr: next } });
        console.log(`${u.nickname} (승인 대기): 제안 점수 ${u.mmr} → ${next}`);
      }
    }
    console.log(`끝: 언랭 초기 점수 회원 ${initials.length}명 중 ${changed}명 다시 계산`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
