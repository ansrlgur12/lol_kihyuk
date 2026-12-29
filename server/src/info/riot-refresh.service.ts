import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { config } from '../common/config';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { RiotCacheService } from '../riot/riot-cache.service';
import { RiotService } from '../riot/riot.service';
import { RiotApiError } from '../riot/riot-api.client';
import { claimAllGuestPlays, fixGuestRatingTimes } from '../matches/guest-plays';

/** 정기 작업: 게임 중인 회원 확인, 솔로 랭크·라이엇 ID 갱신, 캐시 정리. 호출 제한 안에서 나눠서 돈다. */
@Injectable()
export class RiotRefreshService implements OnApplicationBootstrap {
  private readonly log = new Logger('RiotRefresh');
  private liveCursor = 0;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly riot: RiotService, private readonly cache: RiotCacheService, private readonly push: PushService) {}

  /** 서버를 켤 때 프로필 아이콘이 비어 있는 회원만 채운다 (한 번) */
  onApplicationBootstrap() {
    setTimeout(async () => {
      await this.claimGuests();
      await this.fillPuuids().catch((e) => this.log.warn(`PUUID 채우기 실패: ${(e as Error).message}`));
      await this.verifyPuuids().catch((e) => this.log.warn(`PUUID 확인 실패: ${(e as Error).message}`));
      await this.fillProfileIcons().catch((e) => this.log.warn(`프로필 아이콘 채우기 실패: ${(e as Error).message}`));
    }, 5000);
  }

  /** 저장된 PUUID가 지금 API 키로 받은 PUUID와 다르면 바꾼다 (키를 바꾸면 PUUID도 바뀜). 서버 시작·매일 새벽 */
  async verifyPuuids() {
    if (!this.riot.enabled) return;
    const users = await this.prisma.user.findMany({ where: { status: 'ACTIVE', isBot: false, riotPuuid: { not: null } }, select: { id: true } });
    let n = 0;
    for (const u of users) if (await this.repairPuuid(u.id).catch(() => null)) n++;
    this.log.log(`PUUID 확인 ${users.length}명, 바꿈 ${n}명`);
  }

  /** 가입 전에 게스트로 뛴 경기 기록을 회원 전적에 붙인다 */
  async claimGuests() {
    const n = await claimAllGuestPlays(this.prisma as any).catch((e) => {
      this.log.warn(`게스트 기록 붙이기 실패: ${(e as Error).message}`);
      return 0;
    });
    if (n) this.log.log(`게스트 기록 ${n}경기를 회원 전적에 붙임`);
    const t = await fixGuestRatingTimes(this.prisma as any).catch(() => 0);
    if (t) this.log.log(`게스트 기록 레이팅 ${t}건 시각을 초기 점수 뒤로 옮김`);
  }

  /** 라이엇 ID만 있고 PUUID가 없는 회원(예: 시드로 만든 첫 관리자)은 게임 중·전적 확인이 안 돼서 채워 준다 */
  async fillPuuids() {
    if (!this.riot.enabled) return;
    const users = await this.prisma.user.findMany({ where: { riotPuuid: null, isBot: false, status: { in: ['ACTIVE', 'PENDING', 'SUSPENDED'] } }, select: { id: true, riotGameName: true, riotTagLine: true } });
    let n = 0;
    for (const u of users) {
      const acc = await this.riot.accountByRiotId(u.riotGameName, u.riotTagLine).catch(() => null);
      if (!acc?.puuid) continue;
      const taken = await this.prisma.user.findFirst({ where: { riotPuuid: acc.puuid }, select: { id: true } });
      if (taken) continue;
      await this.prisma.user.update({ where: { id: u.id }, data: { riotPuuid: acc.puuid } });
      n++;
    }
    if (users.length) this.log.log(`PUUID ${n}/${users.length}명 채움`);
  }

  async fillProfileIcons() {
    if (!this.riot.enabled) return;
    const users = await this.prisma.user.findMany({ where: { profileIconId: null, riotPuuid: { not: null }, status: { in: ['ACTIVE', 'PENDING', 'SUSPENDED'] } }, select: { id: true, riotPuuid: true } });
    let n = 0;
    for (const u of users) {
      const s = await this.riot.summoner(u.riotPuuid!).catch(() => null);
      if (s?.profileIconId != null) {
        await this.prisma.user.update({ where: { id: u.id }, data: { profileIconId: s.profileIconId } });
        n++;
      }
    }
    if (users.length) this.log.log(`프로필 아이콘 ${n}/${users.length}명 채움`);
  }

  /** 라이엇 PUUID는 API 키마다 달라서, 키를 바꾸면 예전 키로 받은 PUUID는 400으로 거절된다. 라이엇 ID로 다시 받아 저장한다. */
  isStalePuuid(e: unknown) {
    return e instanceof RiotApiError && e.status === 400;
  }

  async repairPuuid(userId: bigint): Promise<string | null> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, riotPuuid: true, riotGameName: true, riotTagLine: true } });
    if (!u) return null;
    await this.cache.invalidate(`account:riotid:${u.riotGameName.toLowerCase()}#${u.riotTagLine.toLowerCase()}`);
    const acc = await this.riot.accountByRiotId(u.riotGameName, u.riotTagLine).catch(() => null);
    if (!acc?.puuid || acc.puuid === u.riotPuuid) return null;
    const taken = await this.prisma.user.findFirst({ where: { riotPuuid: acc.puuid, NOT: { id: u.id } }, select: { id: true } });
    if (taken) return null;
    await this.prisma.user.update({ where: { id: u.id }, data: { riotPuuid: acc.puuid } });
    if (u.riotPuuid) await this.cache.invalidate(`spectator:${u.riotPuuid}`);
    this.log.log(`${u.riotGameName}#${u.riotTagLine} PUUID 다시 맞춤 (API 키 변경)`);
    return acc.puuid;
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async checkLiveGames() {
    if (!this.riot.enabled || this.running) return;
    this.running = true;
    try {
      const users = await this.prisma.user.findMany({ where: { status: 'ACTIVE', isBot: false, riotPuuid: { not: null } }, select: { id: true, riotPuuid: true }, orderBy: { id: 'asc' } });
      if (!users.length) return;
      const batch = Math.min(config.riot.liveCheckBatch, users.length);
      for (let i = 0; i < batch; i++) {
        const u = users[(this.liveCursor + i) % users.length];
        // 회원이 많아 한 번에 다 못 보면 다음 차례까지 결과를 남겨 둔다
        const ttl = Math.max(6 * 60, Math.ceil(users.length / batch) * 5 * 60 + 60);
        await this.cache.invalidate(`spectator:${u.riotPuuid}`);
        try {
          await this.riot.activeGame(u.riotPuuid!, ttl);
        } catch (e) {
          const fixed = this.isStalePuuid(e) ? await this.repairPuuid(u.id).catch(() => null) : null;
          if (fixed) await this.riot.activeGame(fixed, ttl).catch((e2) => this.log.warn(`관전 확인 실패: ${this.riot.describe(e2)}`));
          else this.log.warn(`관전 확인 실패: ${this.riot.describe(e)}`);
        }
      }
      this.liveCursor = (this.liveCursor + batch) % users.length;
    } finally {
      this.running = false;
    }
  }

  /** 매일 새벽 5시(서버 시간): 솔로 랭크와 라이엇 ID(닉네임 변경) 갱신. 내전MMR은 바꾸지 않는다. */
  @Cron('0 0 5 * * *')
  async refreshTiers() {
    await this.claimGuests();
    if (!this.riot.enabled) return;
    await this.fillPuuids().catch(() => undefined);
    await this.verifyPuuids().catch(() => undefined);
    const users = await this.prisma.user.findMany({ where: { status: 'ACTIVE', isBot: false, riotPuuid: { not: null } } });
    let updated = 0;
    for (const u of users) {
      try {
        // 예전 API 키로 받은 PUUID면 먼저 다시 맞춘다
        const check = await this.riot.leagueEntries(u.riotPuuid!, true).then(() => null, (e) => e);
        if (check && this.isStalePuuid(check)) {
          const fixed = await this.repairPuuid(u.id).catch(() => null);
          if (fixed) u.riotPuuid = fixed;
        }
        const [acc, entries, summ] = await Promise.all([
          this.riot.accountByPuuid(u.riotPuuid!),
          this.riot.leagueEntries(u.riotPuuid!, true),
          this.riot.summoner(u.riotPuuid!).catch(() => null),
        ]);
        const solo = entries?.find((e) => e.queueType === 'RANKED_SOLO_5x5');
        const data: any = {
          tierCheckedAt: new Date(),
          tierStatus: solo ? 'RANKED' : 'UNRANKED',
          soloTier: solo?.tier ?? null,
          soloRank: solo?.rank ?? null,
          soloLp: solo?.leaguePoints ?? null,
        };
        if (summ?.profileIconId != null) data.profileIconId = summ.profileIconId;
        // 롤에서 라이엇 ID를 바꾼 회원은 바로 바꾸지 않고, 관리자 승인용 변경 신청을 대신 만들어 둔다
        if (acc && (acc.gameName !== u.riotGameName || acc.tagLine !== u.riotTagLine)) {
          const pending = await this.prisma.nicknameRequest.findFirst({ where: { userId: u.id, status: 'PENDING' } });
          if (!pending) {
            await this.prisma.nicknameRequest.create({
              data: { userId: u.id, oldNickname: `${u.riotGameName}#${u.riotTagLine}`, newNickname: `${acc.gameName}#${acc.tagLine}` },
            });
            this.push.adminRequest('라이엇 ID 변경 신청', `${u.riotGameName}#${u.riotTagLine} → ${acc.gameName}#${acc.tagLine}`, 'riotid');
          }
        }
        await this.prisma.user.update({ where: { id: u.id }, data });
        updated++;
      } catch (e) {
        this.log.warn(`${u.riotGameName}#${u.riotTagLine} 갱신 실패: ${this.riot.describe(e)}`);
      }
    }
    this.log.log(`솔로 랭크 갱신 ${updated}/${users.length}명`);
  }

  @Cron(CronExpression.EVERY_HOUR)
  async cleanup() {
    const n = await this.cache.cleanup();
    if (n) this.log.log(`오래된 캐시 ${n}건 정리`);
  }
}
