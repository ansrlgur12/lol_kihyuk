/**
 * 디스코드 서버에 슬래시 명령(/전적, /랭킹)을 등록한다. 한 번만 돌리면 된다(명령을 바꿨을 때 다시).
 * 사용(server 폴더): npm run discord:register
 */
import { config } from '../common/config';

async function main() {
  const { botToken, appId, guildId } = config.discord;
  if (!botToken || !appId || !guildId) {
    console.log('.env에 DISCORD_BOT_TOKEN, DISCORD_APP_ID, DISCORD_GUILD_ID가 있어야 해요');
    process.exit(1);
  }
  const commands = [
    {
      name: '전적',
      description: '회원의 내전레이팅·협곡 내전 승패·최근 경기',
      options: [{ type: 3, name: '라이엇id', description: '라이엇 ID (이름#태그, 이름만 적어도 돼요)', required: true }],
    },
    { name: '랭킹', description: '내전레이팅 TOP 10' },
  ];
  const res = await fetch(`https://discord.com/api/v10/applications/${appId}/guilds/${guildId}/commands`, {
    method: 'PUT',
    headers: { Authorization: `Bot ${botToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!res.ok) {
    console.log(`등록 실패 ${res.status}: ${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
  console.log('등록 완료: /전적, /랭킹');
}

main();
