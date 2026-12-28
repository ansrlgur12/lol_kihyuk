/**
 * 첫 관리자 계정 만들기 (설계 문서: "첫 관리자 계정은 배포할 때 시드 스크립트나 환경 변수로 만듭니다")
 * 사용: ADMIN_LOGIN_ID=... ADMIN_PASSWORD=... ADMIN_RIOT_ID='닉네임#태그' ADMIN_MAIN=MID ADMIN_SUB=TOP npm run seed:admin
 * 이미 있는 아이디면 관리자 권한과 활동 상태만 준다.
 */
import '../common/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, type Position } from '@prisma/client';
import { parseRiotId } from '../common/serialize';
import { CONSENT_VERSION } from '../common/config';

async function main() {
  const prisma = new PrismaClient();
  const loginId = process.env.ADMIN_LOGIN_ID;
  const password = process.env.ADMIN_PASSWORD;
  const riot = parseRiotId(process.env.ADMIN_RIOT_ID || '');
  const main = (process.env.ADMIN_MAIN || 'FILL') as Position;
  const sub = (process.env.ADMIN_SUB || 'FILL') as Position;
  if (!loginId || !password || !riot) {
    console.error('ADMIN_LOGIN_ID, ADMIN_PASSWORD, ADMIN_RIOT_ID(닉네임#태그)를 환경 변수로 넣어 주세요');
    process.exit(1);
  }
  const existing = await prisma.user.findUnique({ where: { loginId } });
  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { role: 'ADMIN', status: 'ACTIVE' } });
    console.log(`기존 계정 ${loginId}에 관리자 권한을 줬어요`);
  } else {
    const u = await prisma.user.create({
      data: {
        loginId,
        passwordHash: await bcrypt.hash(password, 10),
        nickname: `${riot.gameName}#${riot.tagLine}`,
        riotGameName: riot.gameName,
        riotTagLine: riot.tagLine,
        mainPosition: main,
        subPosition: sub,
        status: 'ACTIVE',
        role: 'ADMIN',
        mmr: 1000,
        approvedAt: new Date(),
        termsAgreedAt: new Date(),
        privacyAgreedAt: new Date(),
        recordsConsentAt: new Date(),
        consentVersion: CONSENT_VERSION,
      },
    });
    await prisma.mmrHistory.create({ data: { userId: u.id, type: 'INITIAL', mmrBefore: 1000, mmrAfter: 1000, delta: 0, reason: '첫 관리자 (승인 화면에서 티어를 다시 조회해 점수를 조정하세요)' } });
    console.log(`관리자 ${loginId} 계정을 만들었어요. 로그인 뒤 회원 관리에서 티어를 다시 조회하면 라이엇 계정이 연결돼요`);
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
