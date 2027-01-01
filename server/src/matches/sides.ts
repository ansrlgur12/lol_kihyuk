import type { Prisma } from '@prisma/client';

/** 경기의 블루·레드를 맞바꾼다 (팀 구성·팀장은 그대로): 참가자 팀 색, 레이팅 합, 팀 번호 */
export async function swapSides(tx: Prisma.TransactionClient, matchId: bigint) {
  await tx.$executeRaw`UPDATE match_participants SET team = CASE team WHEN 'BLUE' THEN 'RED' WHEN 'RED' THEN 'BLUE' ELSE team END WHERE match_id = ${matchId}`;
  const m = await tx.match.findUniqueOrThrow({ where: { id: matchId }, select: { blueMmrSum: true, redMmrSum: true, blueTeamNo: true, redTeamNo: true } });
  await tx.match.update({
    where: { id: matchId },
    data: { blueMmrSum: m.redMmrSum, redMmrSum: m.blueMmrSum, blueTeamNo: m.redTeamNo, redTeamNo: m.blueTeamNo },
  });
}

type TitleSrc = { title: string; kind?: string; capacity?: number; parentId?: bigint | null; parent?: { kind: string; capacity: number } | null; _count?: { games: number } };

/** 결과가 난 경기를 가리키는 Prisma select: 3판 2선 1경기 이름을 붙이는 데 쓴다 */
export const titleSelect = {
  title: true,
  kind: true,
  capacity: true,
  parentId: true,
  parent: { select: { kind: true, capacity: true } },
  _count: { select: { games: { where: { status: 'COMPLETED' as const } } } },
};

/** 3판 2선으로 2경기 이상 치른 방의 첫 경기는 '… 1경기' (20·30명 방의 경기는 '… 1세트') */
export function seriesTitle(m: TitleSrc) {
  if (!m._count?.games || m.kind !== 'SCRIM') return m.title;
  if (!m.parentId && (m.capacity ?? 10) <= 10) return `${m.title} 1경기`;
  if (m.parent && m.parent.kind === 'SCRIM' && m.parent.capacity > 10) return `${m.title} 1세트`;
  return m.title;
}
