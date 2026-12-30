/**
 * 환영 채널에 '별명 설정' 버튼 메시지를 올린다. 누르면 라이엇 ID를 받아 서버 별명을 바꾸고 역할을 준다.
 * 사용(server 폴더): npm run discord:welcome -- <환영 채널 이름이나 ID> <줄 역할 이름이나 ID>
 *   예: npm run discord:welcome -- 환영 멤버
 */
import { config } from '../common/config';

const API = process.env.DISCORD_API_BASE || 'https://discord.com/api/v10';

async function api(method: string, path: string, body?: unknown) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bot ${config.discord.botToken}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`디스코드 ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<any>;
}

const pick = (list: any[], q: string) => (Array.isArray(list) ? list.find((x) => x.id === q) ?? list.filter((x) => x.name === q.replace(/^#|^@/, '')) : []);

async function main() {
  const { botToken, guildId } = config.discord;
  const [chArg, roleArg] = process.argv.slice(2);
  if (!botToken || !guildId) throw new Error('.env에 DISCORD_BOT_TOKEN, DISCORD_GUILD_ID가 있어야 해요');
  if (!chArg) throw new Error('사용: npm run discord:welcome -- <환영 채널> <역할>');
  const resolve = async (kind: 'channels' | 'roles', q: string) => {
    if (/^\d{15,}$/.test(q)) return q;
    const found = pick(await api('GET', `/guilds/${guildId}/${kind}`), q);
    const list = Array.isArray(found) ? found : [found];
    if (list.length !== 1) throw new Error(`${kind === 'channels' ? '채널' : '역할'} '${q}'을(를) ${list.length ? '여러 개' : '못'} 찾았어요. ID로 적어 주세요`);
    return list[0].id as string;
  };
  const channel = await resolve('channels', chArg);
  const role = roleArg ? await resolve('roles', roleArg) : '';
  await api('POST', `/channels/${channel}/messages`, {
    embeds: [{ title: '서버 별명 설정', description: '아래 버튼을 눌러 라이엇 ID(이름#태그)를 적으면 서버 별명이 라이엇 ID로 바뀌고 다른 채널이 열립니다.', color: 0xc8a04e }],
    components: [{ type: 1, components: [{ type: 2, style: 1, label: '별명 설정', custom_id: `setnick:${role}` }] }],
  });
  console.log(`환영 채널(${channel})에 별명 설정 버튼을 올렸어요${role ? `, 누르면 역할(${role})을 줘요` : ''}`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
