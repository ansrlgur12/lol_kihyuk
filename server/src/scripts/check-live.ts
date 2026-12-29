/**
 * 게임 중 확인 점검: 회원마다 저장된 PUUID가 지금 API 키로 받은 PUUID와 같은지, 관전 API가 뭐라고 하는지 보여 준다.
 * 사용(server 폴더): npm run check:live
 * 키·비밀번호는 출력하지 않는다.
 */
import { config } from '../common/config';
import { PrismaClient } from '@prisma/client';

async function riot(route: string, path: string) {
  const res = await fetch(`https://${route}.api.riotgames.com${path}`, { headers: { 'X-Riot-Token': config.riot.apiKey } });
  const body: any = res.ok ? await res.json().catch(() => null) : null;
  return { status: res.status, body } as { status: number; body: any };
}

async function main() {
  if (!config.riot.apiKey) {
    console.log('RIOT_API_KEY가 비어 있어요');
    return;
  }
  const prisma = new PrismaClient();
  const users = await prisma.user.findMany({ where: { status: 'ACTIVE', isBot: false }, orderBy: { id: 'asc' }, select: { riotGameName: true, riotTagLine: true, riotPuuid: true } });
  for (const u of users) {
    const name = `${u.riotGameName}#${u.riotTagLine}`;
    const acc = await riot(config.riot.region, `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(u.riotGameName)}/${encodeURIComponent(u.riotTagLine)}`);
    const nowPuuid: string | undefined = acc.body?.puuid;
    const same = !u.riotPuuid ? 'PUUID 없음' : !nowPuuid ? `라이엇 ID 조회 실패(${acc.status})` : nowPuuid === u.riotPuuid ? 'PUUID 일치' : 'PUUID 다름';
    const target = nowPuuid || u.riotPuuid;
    const live = target ? await riot(config.riot.platform, `/lol/spectator/v5/active-games/by-summoner/${target}`) : null;
    const liveText = !live ? '-' : live.status === 200 ? `게임 중 (큐 ${live.body?.gameQueueConfigId})` : live.status === 404 ? '게임 아님' : `관전 오류 ${live.status}`;
    console.log(`${name} | ${same} | ${liveText}`);
    await new Promise((r) => setTimeout(r, 120));
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
