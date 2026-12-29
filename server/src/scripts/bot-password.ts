/**
 * 운영 봇 계정 JUYEOP#LOL(로그인 아이디 juyeop_bot)의 비밀번호를 정한다. 계정이 없으면 만든다.
 * 비밀번호는 서버 터미널에서 직접 입력하고 화면에는 보이지 않는다.
 * 사용 (server 폴더): npm run bot:password
 */
import '../common/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { CONSENT_VERSION } from '../common/config';

const LOGIN_ID = 'juyeop_bot';

function ask(question: string): Promise<string> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    let value = '';
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') {
          stdin.setRawMode?.(false);
          stdin.pause();
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (c === '\u0003') process.exit(1);
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on('data', onData);
  });
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const pw = await ask('봇 비밀번호(8자 이상): ');
    if (pw.length < 8 || pw.length > 72) throw new Error('비밀번호는 8~72자예요');
    if ((await ask('한 번 더: ')) !== pw) throw new Error('두 번 입력한 비밀번호가 달라요');
    const passwordHash = await bcrypt.hash(pw, 10);
    const now = new Date();
    const common = {
      passwordHash,
      status: 'ACTIVE' as const,
      isBot: true,
      termsAgreedAt: now,
      privacyAgreedAt: now,
      recordsConsentAt: now,
      consentVersion: CONSENT_VERSION,
    };
    const existing = await prisma.user.findFirst({ where: { OR: [{ loginId: LOGIN_ID }, { nickname: 'JUYEOP#LOL' }] } });
    if (existing) {
      await prisma.user.update({ where: { id: existing.id }, data: common });
    } else {
      await prisma.user.create({
        data: { ...common, loginId: LOGIN_ID, nickname: 'JUYEOP#LOL', riotGameName: 'JUYEOP', riotTagLine: 'LOL', mainPosition: 'FILL', subPosition: 'FILL', tierStatus: 'UNRANKED', approvedAt: now },
      });
    }
    console.log(`봇 계정 비밀번호를 정했어요. 로그인 아이디: ${LOGIN_ID}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
