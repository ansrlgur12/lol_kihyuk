/**
 * 사이트 공지를 디스코드 공지 채널에 올린다 (이미 올린 공지는 내용만 고친다).
 * 사용(server 폴더):
 *   npm run discord:notice            공지 목록과 디스코드 게시 여부 보기
 *   npm run discord:notice -- 5       5번 공지 올리기·고치기
 *   npm run discord:notice -- latest  가장 최근 공지 올리기·고치기
 *   npm run discord:notice -- all     아직 안 올린 공지를 오래된 순서대로 전부 올리기 (패치노트는 안 올리고, 올라가 있으면 지움)
 */
import { config } from '../common/config';
import { PrismaService } from '../prisma/prisma.service';
import { DiscordService } from '../discord/discord.service';

async function main() {
  const prisma = new PrismaService();
  try {
    const arg = process.argv[2];
    if (!arg) {
      const list = await prisma.notice.findMany({ orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, title: true, category: true, discordMessageId: true } });
      for (const n of list) console.log(`${n.id} | ${n.category === 'PATCH' ? '패치노트' : '공지'} | ${n.discordMessageId ? '디스코드에 있음' : '안 올림'} | ${n.title}`);
      return;
    }
    if (!config.discord.botToken || !config.discord.noticeChannelId) {
      console.log('server/.env에 DISCORD_BOT_TOKEN과 DISCORD_CHANNEL_NOTICE가 있어야 해요');
      process.exitCode = 1;
      return;
    }
    const discord = new DiscordService(prisma, undefined as never);
    if (arg === 'all') {
      const list = await prisma.notice.findMany({
        where: { OR: [{ category: 'NOTICE', discordMessageId: null }, { category: 'PATCH', discordMessageId: { not: null } }] },
        orderBy: { createdAt: 'asc' },
        select: { id: true, title: true },
      });
      if (!list.length) console.log('새로 올릴 공지가 없어요');
      for (const n of list) {
        const r = await discord.syncNotice(n.id);
        console.log(`${n.id} | ${r === 'posted' ? '올림' : r === 'removed' ? '패치노트라 디스코드에서 지움' : '실패'} | ${n.title}`);
        await new Promise((ok) => setTimeout(ok, 1500));
      }
      return;
    }
    const id = arg === 'latest' ? (await prisma.notice.findFirst({ where: { category: 'NOTICE' }, orderBy: { createdAt: 'desc' }, select: { id: true } }))?.id : /^\d+$/.test(arg) ? BigInt(arg) : undefined;
    if (!id) {
      console.log('공지를 찾을 수 없어요');
      process.exitCode = 1;
      return;
    }
    const r = await discord.syncNotice(id);
    console.log(r === 'posted' ? `${id}번 공지를 디스코드에 올렸어요` : r === 'edited' ? `${id}번 공지의 디스코드 글을 고쳤어요` : r === 'removed' ? `${id}번은 패치노트라 디스코드에서 지웠어요` : r === 'skipped' ? `${id}번은 패치노트라 올리지 않아요` : '올리지 못했어요');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
