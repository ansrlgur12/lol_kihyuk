/**
 * 진영을 바꿔 들어간 경기(예: 3판 2선 2경기) 바로잡기: 리플레이의 실제 진영과 사이트 팀 색이 반대로 저장된 경기를 찾아
 * 팀 색·이긴 팀·레이팅 합·게스트 팀을 실제 진영에 맞춘다. 승패·레이팅 변동은 그대로. 다시 돌려도 안전하다.
 * 사용(server 폴더): npm run fix:sides
 */
import { PrismaClient } from '@prisma/client';
import { riotIdKey, type ReplayInfo } from '../domain/replay';
import { swapSides } from '../matches/sides';

async function main() {
  const prisma = new PrismaClient();
  try {
    const list = await prisma.match.findMany({
      where: { status: 'COMPLETED', replayStats: { not: null }, winnerTeam: { not: null } },
      select: { id: true, title: true, winnerTeam: true, replayStats: true, participants: { where: { team: { not: null } }, select: { team: true, user: { select: { riotPuuid: true, riotGameName: true, riotTagLine: true } } } } },
    });
    let fixed = 0;
    for (const m of list) {
      let info: ReplayInfo;
      try {
        info = JSON.parse(m.replayStats!) as ReplayInfo;
      } catch {
        continue;
      }
      const cnt: Record<number, { BLUE: number; RED: number }> = { 100: { BLUE: 0, RED: 0 }, 200: { BLUE: 0, RED: 0 } };
      for (const r of info.players) {
        const key = r.gameName ? riotIdKey(r.gameName, r.tagLine) : r.name?.includes('#') ? riotIdKey(r.name.split('#')[0], r.name.split('#')[1]) : null;
        const p = m.participants.find((x) => (r.puuid && x.user.riotPuuid === r.puuid) || (key && riotIdKey(x.user.riotGameName, x.user.riotTagLine) === key));
        if (p?.team && cnt[r.team]) cnt[r.team][p.team]++;
      }
      const flip = cnt[100].RED > cnt[100].BLUE && cnt[200].BLUE > cnt[200].RED;
      if (!flip) continue;
      const winner = m.winnerTeam === 'BLUE' ? 'RED' : 'BLUE';
      await prisma.$transaction(async (tx) => {
        await swapSides(tx, m.id);
        await tx.match.update({ where: { id: m.id }, data: { winnerTeam: winner } });
        await tx.$executeRaw`UPDATE guest_plays SET team = CASE team WHEN 'BLUE' THEN 'RED' WHEN 'RED' THEN 'BLUE' ELSE team END WHERE match_id = ${m.id}`;
      });
      fixed++;
      console.log(`${m.id} ${m.title}: ${m.winnerTeam === 'BLUE' ? '블루' : '레드'} 승리 → ${winner === 'BLUE' ? '블루' : '레드'} 승리 (팀 구성·승패·레이팅 그대로)`);
    }
    console.log(fixed ? `${fixed}경기를 실제 진영에 맞췄어요` : '바로잡을 경기가 없어요');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
