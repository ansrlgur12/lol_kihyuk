import { Injectable, Logger } from '@nestjs/common';
import webpush from 'web-push';
import { config } from '../common/config';
import { PrismaService } from '../prisma/prisma.service';
import { kstText, roomLabel } from '../discord/discord.service';

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** 웹 푸시 알림: 새 모집 방이 열리면 알림을 켠 회원에게 보낸다 */
@Injectable()
export class PushService {
  private readonly log = new Logger('Push');
  private ready = false;

  constructor(private readonly prisma: PrismaService) {
    const { publicKey, privateKey } = config.push;
    if (!publicKey || !privateKey) return;
    const origin = config.appOrigins[0] || '';
    const subject = origin.startsWith('https://') ? origin : 'mailto:push@localhost.invalid';
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      this.ready = true;
    } catch (e) {
      this.log.warn(`푸시 키 설정 실패: ${(e as Error).message}`);
    }
  }

  get publicKey() {
    return this.ready ? config.push.publicKey : '';
  }

  async subscribe(userId: bigint, sub: PushSub) {
    const data = { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth };
    await this.prisma.pushSubscription.upsert({ where: { endpoint: sub.endpoint }, create: { endpoint: sub.endpoint, ...data }, update: data });
  }

  async unsubscribe(userId: bigint, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint, userId } });
  }

  /** 새 모집 방 알림 (내전·자유랭크·칼바람 모두, 방을 만든 사람은 빼고) */
  newRoom(matchId: bigint | string) {
    if (!this.ready) return;
    this.sendNewRoom(BigInt(matchId)).catch((e) => this.log.warn(`모집 알림 실패: ${(e as Error).message}`));
  }

  private async sendNewRoom(id: bigint) {
    const m = await this.prisma.match.findUnique({ where: { id }, include: { createdBy: { select: { nickname: true } } } });
    if (!m || m.parentId || m.kind === 'TOURNAMENT' || m.status !== 'OPEN') return;
    const subs = await this.prisma.pushSubscription.findMany({
      where: { userId: { not: m.createdById }, user: { status: 'ACTIVE' } },
    });
    const payload = {
      title: `[${roomLabel(m)}] ${m.title}`,
      body: `${m.startWhenFull ? '모바시' : kstText(m.scheduledAt)} · 방장 ${m.createdBy.nickname}`,
      url: `/matches/${m.id}`,
      tag: `match-${m.id}`,
    };
    const sent = await this.sendTo(subs, payload);
    this.log.log(`모집 알림 ${sent}/${subs.length}건 보냄: ${m.title}`);
  }

  /** 정한 회원들에게 (활동 중인 회원만) */
  toUsers(userIds: bigint[], data: { title: string; body: string; url: string; tag: string }) {
    if (!this.ready || !userIds.length) return;
    (async () => {
      const subs = await this.prisma.pushSubscription.findMany({ where: { userId: { in: userIds }, user: { status: 'ACTIVE' } } });
      await this.sendTo(subs, data);
    })().catch((e) => this.log.warn(`알림 실패: ${(e as Error).message}`));
  }

  /** 가입·변경 신청 알림: 관리자에게만 */
  adminRequest(title: string, body: string, tab: 'pending' | 'riotid' | 'peak') {
    if (!this.ready) return;
    (async () => {
      const subs = await this.prisma.pushSubscription.findMany({ where: { user: { role: 'ADMIN', status: 'ACTIVE' } } });
      const sent = await this.sendTo(subs, { title, body, url: `/admin?tab=${tab}`, tag: `admin-${tab}` });
      this.log.log(`관리자 알림 ${sent}/${subs.length}건 보냄: ${title}`);
    })().catch((e) => this.log.warn(`관리자 알림 실패: ${(e as Error).message}`));
  }

  private async sendTo(subs: { id: bigint; endpoint: string; p256dh: string; auth: string }[], data: { title: string; body: string; url: string; tag: string }) {
    if (!subs.length) return 0;
    const payload = JSON.stringify(data);
    let sent = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'high' });
          sent++;
        } catch (e: any) {
          // 구독이 끝난 기기(앱 삭제·알림 끔)는 지운다
          if (e?.statusCode === 404 || e?.statusCode === 410) await this.prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => undefined);
          else this.log.warn(`푸시 실패 (${e?.statusCode ?? '-'}): ${e?.body || e?.message}`);
        }
      }),
    );
    return sent;
  }
}
