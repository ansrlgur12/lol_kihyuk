/**
 * 팀 나누기 화면 시험용: 시험 회원 34명과 10·20·30명이 다 차고 대기 5명씩 있는 내전 방 3개를 만든다.
 * 방장은 HOST_LOGIN_ID(없으면 첫 관리자)이고, 방장도 참가자로 들어간다.
 *
 *   npm run seed:test-rooms            만들기 (이미 있으면 지우고 다시)
 *   npm run seed:test-rooms -- --clean  시험 회원·시험 방을 모두 지우기
 *
 * 시험 회원은 라이엇 계정이 없어 대회 코드는 만들어지지 않는다 (팀 확정까지는 된다).
 */
import '../common/config';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { PrismaClient, type Position, type Tier, type Division } from '@prisma/client';
import { initialMmrFromTier } from '../domain/mmr';

const PREFIX = 'zz_test_';
const ROOM_TAG = '[시험]';
const LANES: Position[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'];
const TIERS: [Tier | null, Division | null][] = [
  ['DIAMOND', 'II'], ['EMERALD', 'I'], ['PLATINUM', 'III'], ['GOLD', 'I'], ['GOLD', 'IV'], ['SILVER', 'II'], ['SILVER', 'IV'], ['BRONZE', 'I'],
  ['EMERALD', 'IV'], ['PLATINUM', 'I'], [null, null], ['DIAMOND', 'IV'], ['GOLD', 'II'], ['SILVER', 'I'], ['PLATINUM', 'IV'], ['BRONZE', 'III'],
  ['MASTER', null], ['EMERALD', 'III'], ['GOLD', 'III'], ['SILVER', 'III'], ['PLATINUM', 'II'], ['IRON', 'I'], ['DIAMOND', 'III'], ['GOLD', 'IV'],
  ['EMERALD', 'II'], ['SILVER', 'II'], ['PLATINUM', 'III'], ['BRONZE', 'IV'], ['GOLD', 'I'],
  ['DIAMOND', 'I'], ['SILVER', 'III'], ['GOLD', 'II'], ['EMERALD', 'III'], ['BRONZE', 'II'],
];

async function clean(prisma: PrismaClient) {
  const users = await prisma.user.findMany({ where: { loginId: { startsWith: PREFIX } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const rooms = await prisma.match.findMany({ where: { title: { startsWith: ROOM_TAG }, parentId: null }, select: { id: true } });
  const roomIds = rooms.map((r) => r.id);
  const games = await prisma.match.findMany({ where: { parentId: { in: roomIds } }, select: { id: true } });
  const matchIds = [...roomIds, ...games.map((g) => g.id)];
  await prisma.mmrHistory.deleteMany({ where: { OR: [{ userId: { in: ids } }, { matchId: { in: matchIds } }] } });
  await prisma.matchParticipant.deleteMany({ where: { OR: [{ userId: { in: ids } }, { matchId: { in: matchIds } }] } });
  await prisma.match.deleteMany({ where: { id: { in: games.map((g) => g.id) } } });
  await prisma.match.deleteMany({ where: { id: { in: roomIds } } });
  await prisma.nicknameRequest.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  console.log(`시험 회원 ${ids.length}명, 시험 방 ${roomIds.length}개(경기 ${games.length}개)를 지웠어요`);
}

async function main() {
  const prisma = new PrismaClient();
  await clean(prisma);
  if (process.argv.includes('--clean')) return prisma.$disconnect();

  const hostLogin = process.env.HOST_LOGIN_ID;
  const host = hostLogin
    ? await prisma.user.findUnique({ where: { loginId: hostLogin } })
    : await prisma.user.findFirst({ where: { role: 'ADMIN', status: 'ACTIVE' }, orderBy: { id: 'asc' } });
  if (!host) {
    console.error('방장 계정을 찾지 못했어요. HOST_LOGIN_ID=로그인아이디 로 알려 주세요');
    process.exit(1);
  }

  // 로그인은 안 되는 시험 회원 (비밀번호는 아무도 모르는 값)
  const hash = await bcrypt.hash(randomBytes(24).toString('hex'), 10);
  const testers = [];
  for (let i = 0; i < TIERS.length; i++) {
    const [tier, rank] = TIERS[i];
    const no = String(i + 1).padStart(2, '0');
    const main = i % 7 === 6 ? 'FILL' : LANES[i % 5];
    const sub = LANES[(i + 2) % 5];
    testers.push(
      await prisma.user.create({
        data: {
          loginId: `${PREFIX}${no}`,
          passwordHash: hash,
          nickname: `시험회원${no}#TEST`,
          riotGameName: `시험회원${no}`,
          riotTagLine: 'TEST',
          mainPosition: main as Position,
          subPosition: sub,
          soloTier: tier,
          soloRank: rank,
          soloLp: tier === 'MASTER' ? 120 : 50,
          tierStatus: tier ? 'RANKED' : 'UNRANKED',
          tierCheckedAt: new Date(),
          mmr: initialMmrFromTier(tier, rank, tier === 'MASTER' ? 120 : 50),
          status: 'ACTIVE',
          approvedAt: new Date(),
          termsAgreedAt: new Date(),
          privacyAgreedAt: new Date(),
          recordsConsentAt: new Date(),
        },
      }),
    );
  }

  const when = new Date(Date.now() + 24 * 3600_000);
  when.setHours(21, 0, 0, 0);
  const rooms: [number, 'AUTO' | 'RELAY'][] = [
    [10, 'AUTO'],
    [20, 'RELAY'],
    [30, 'AUTO'],
  ];
  for (const [capacity, teamMode] of rooms) {
    const m = await prisma.match.create({
      data: {
        title: `${ROOM_TAG} ${capacity}명 ${teamMode === 'AUTO' ? '자동 배정' : '릴레이 뽑기'}`,
        scheduledAt: when,
        capacity,
        teamMode,
        createdById: host.id,
        memo: '팀 나누기 시험용 방이에요. 다 쓰면 server 폴더에서 npm run seed:test-rooms -- --clean 으로 지워 주세요',
      },
    });
    const members = [host, ...testers.slice(0, capacity - 1)];
    for (const [i, u] of members.entries()) {
      await prisma.matchParticipant.create({ data: { matchId: m.id, userId: u.id, entryStatus: 'JOINED', joinedAt: new Date(Date.now() - (members.length - i) * 1000) } });
    }
    const waiters = testers.slice(capacity - 1, capacity + 4);
    for (const [i, u] of waiters.entries()) {
      await prisma.matchParticipant.create({ data: { matchId: m.id, userId: u.id, entryStatus: 'WAITING', joinedAt: new Date(Date.now() + (i + 1) * 1000) } });
    }
    console.log(`방 ${m.id}: ${m.title} (${members.length}명, 대기 ${waiters.length}명)`);
  }
  console.log(`방장: ${host.nickname}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
