import { Injectable, Logger } from '@nestjs/common';
import { config } from '../common/config';
import { PrismaService } from '../prisma/prisma.service';
import { RiotCacheService } from '../riot/riot-cache.service';
import { POSITION_LABEL } from '../domain/positions';
import { noticeToMarkdown } from './notice-markdown';
import { seriesTitle, titleSelect } from '../matches/sides';

const API = process.env.DISCORD_API_BASE || 'https://discord.com/api/v10';
const NAVY = 0x14213d;
const GOLD = 0xc8a04e;
const BLUE = 0x2f7de1;
const RED = 0xe5484d;

const STATUS_TEXT: Record<string, string> = {
  OPEN: '모집 중',
  DRAFTING: '팀 나누는 중',
  LOCKED: '팀 확정',
  COMPLETED: '경기 끝',
  CANCELED: '취소됨',
};

const LANE_ORDER = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'];

export function kstText(d: Date) {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(d);
}

/** 알림 채널: 내전(협곡·칼바람 모두)은 내전 채널, 5인 자유랭크는 자랭 채널, 5인 칼바람은 칼바람 채널. 비어 있으면 기본 채널 */
export function channelFor(m: { kind: string; mapType: string }) {
  const d = config.discord;
  if (m.kind === 'PARTY') return (m.mapType === 'HOWLING_ABYSS' ? d.aramChannelId : d.flexChannelId) || d.channelId;
  return d.scrimChannelId || d.channelId;
}

export function roomLabel(m: { kind: string; mapType: string; capacity: number }) {
  if (m.kind === 'PARTY') return m.mapType === 'HOWLING_ABYSS' ? '칼바람 5인' : '자유랭크 5인';
  return `${m.mapType === 'HOWLING_ABYSS' ? '칼바람 ' : ''}내전 ${m.capacity}인`;
}

/**
 * 디스코드 봇: 모집 카드(인원 바뀌면 수정), 인원 마감 호출, 팀 발표, 결과 게시.
 * 게이트웨이 접속 없이 REST로만 보낸다. 실패해도 사이트 동작에는 영향이 없다.
 */
@Injectable()
export class DiscordService {
  private readonly log = new Logger('Discord');
  constructor(private readonly prisma: PrismaService, private readonly cache: RiotCacheService) {}

  get enabled() {
    const d = config.discord;
    return !!(d.botToken && (d.channelId || d.scrimChannelId || d.flexChannelId || d.aramChannelId));
  }

  get site() {
    return (config.appOrigins[0] || '').replace(/\/$/, '');
  }

  async api<T = any>(method: string, path: string, body?: unknown, retry = true): Promise<T | null> {
    const res = await fetch(API + path, {
      method,
      headers: { Authorization: `Bot ${config.discord.botToken}`, 'Content-Type': 'application/json', 'User-Agent': 'DiscordBot (juyeop.lol, 1.0)' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 429 && retry) {
      const j: any = await res.json().catch(() => ({}));
      await new Promise((r) => setTimeout(r, Math.min(5000, Math.ceil((j.retry_after ?? 1) * 1000))));
      return this.api(method, path, body, false);
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`디스코드 ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.status === 204 ? null : ((await res.json()) as T);
  }

  /** 사이트 작업을 막지 않도록 뒤에서 돌린다 */
  fire(what: string, fn: () => Promise<unknown>) {
    if (!this.enabled) return;
    fn().catch((e) => this.log.warn(`${what} 실패: ${(e as Error).message}`));
  }

  // ---------- 공지사항 ----------

  get noticeEnabled() {
    return !!(config.discord.botToken && config.discord.noticeChannelId);
  }

  /** 사이트 공지를 공지 채널에 올리거나(처음) 고친다(이미 올린 글). 지워진 메시지면 새로 올린다 */
  async syncNotice(id: bigint) {
    if (!this.noticeEnabled) return null;
    const n = await this.prisma.notice.findUnique({ where: { id }, include: { author: { select: { nickname: true } } } });
    if (!n) return null;
    const ch = config.discord.noticeChannelId;
    // 패치노트는 공지 채널에 올리지 않는다. 이미 올라가 있으면 지운다
    if (n.category === 'PATCH') {
      if (!n.discordMessageId) return 'skipped';
      await this.api('DELETE', `/channels/${ch}/messages/${n.discordMessageId}`);
      await this.prisma.notice.update({ where: { id }, data: { discordMessageId: null }, select: { id: true } });
      return 'removed';
    }
    const url = `${this.site}/notices/${n.id}`;
    let text = noticeToMarkdown(n.body);
    if (text.length > 4000) text = text.slice(0, 3900).replace(/\n[^\n]*$/, '') + `\n\n… [전체 보기](${url})`;
    const embed = {
      title: n.title.slice(0, 256),
      url,
      description: text || undefined,
      color: GOLD,
      footer: { text: `JUYEOP.LOL 공지사항${n.author ? ` · ${n.author.nickname}` : ''}` },
      timestamp: n.createdAt.toISOString(),
    };
    let msgId = n.discordMessageId;
    if (msgId) {
      const edited = await this.api('PATCH', `/channels/${ch}/messages/${msgId}`, { embeds: [embed] });
      if (!edited) msgId = null;
    }
    if (!msgId) {
      const sent = await this.api<{ id: string }>('POST', `/channels/${ch}/messages`, { embeds: [embed] });
      if (sent?.id) await this.prisma.notice.update({ where: { id }, data: { discordMessageId: sent.id }, select: { id: true } });
      return sent?.id ? 'posted' : null;
    }
    return 'edited';
  }

  noticeChanged(id: bigint) {
    if (!this.noticeEnabled) return;
    this.syncNotice(id).catch((e) => this.log.warn(`공지 게시 실패: ${(e as Error).message}`));
  }

  noticeDeleted(messageId: string | null) {
    if (!this.noticeEnabled || !messageId) return;
    this.api('DELETE', `/channels/${config.discord.noticeChannelId}/messages/${messageId}`).catch((e) => this.log.warn(`공지 삭제 실패: ${(e as Error).message}`));
  }

  // ---------- 1·2. 모집 카드와 인원 마감 호출 ----------

  private queues = new Map<string, Promise<unknown>>();

  /** 같은 방 카드는 한 번에 하나씩 (동시에 참가해도 카드가 두 번 올라가거나 옛 숫자로 덮이지 않게) */
  recruitChanged(matchId: bigint | string) {
    if (!this.enabled) return;
    const key = String(matchId);
    const prev = this.queues.get(key) ?? Promise.resolve();
    const next = prev
      .then(() => this.syncRecruit(BigInt(matchId)))
      .catch((e) => this.log.warn(`모집 카드 실패: ${(e as Error).message}`))
      .finally(() => {
        if (this.queues.get(key) === next) this.queues.delete(key);
      });
    this.queues.set(key, next);
  }

  recruitDeleted(messageId: string, room: { kind: string; mapType: string }) {
    this.fire('모집 카드 삭제', () => this.api('DELETE', `/channels/${channelFor(room)}/messages/${messageId}`));
  }

  private async syncRecruit(id: bigint) {
    const m = await this.prisma.match.findUnique({
      where: { id },
      include: {
        createdBy: { select: { nickname: true } },
        participants: { where: { entryStatus: { in: ['JOINED', 'WAITING'] } }, orderBy: { joinedAt: 'asc' }, include: { user: { select: { id: true, nickname: true, riotGameName: true, riotTagLine: true } } } },
      },
    });
    if (!m || m.parentId || m.kind === 'TOURNAMENT' || !m.discordNotify) return;
    const joined = m.participants.filter((p) => p.entryStatus === 'JOINED');
    const waiting = m.participants.length - joined.length;
    const full = joined.length >= m.capacity;
    const status = m.status === 'OPEN' && full ? '모집 완료' : m.kind === 'PARTY' && m.status === 'COMPLETED' ? '종료' : STATUS_TEXT[m.status] || m.status;
    const names = joined.map((p) => p.user.nickname).join('\n');
    const embed = {
      title: `[${roomLabel(m)}] ${m.title}`.slice(0, 256),
      url: `${this.site}/matches/${m.id}`,
      color: m.status === 'CANCELED' ? 0x8a94a6 : m.status === 'OPEN' ? GOLD : NAVY,
      fields: [
        { name: '시작', value: m.startWhenFull ? '모바시 (모이면 바로 시작)' : kstText(m.scheduledAt), inline: true },
        { name: '인원', value: `${joined.length}/${m.capacity}${waiting ? ` (대기 ${waiting})` : ''}`, inline: true },
        { name: '상태', value: status, inline: true },
        { name: '참가자', value: (names || '아직 없어요').slice(0, 1024) },
      ],
      footer: { text: `방장 ${m.createdBy.nickname}` },
    };
    // 모집 중일 때만 사이트 방으로 가는 참여하기 버튼
    const components =
      m.status === 'OPEN'
        ? [{ type: 1, components: [{ type: 2, style: 5, label: '참여하기', url: `${this.site}/matches/${m.id}` }] }]
        : [];
    const ch = channelFor(m);
    let msgId = m.discordMessageId;
    if (msgId) {
      const edited = await this.api('PATCH', `/channels/${ch}/messages/${msgId}`, { embeds: [embed], components });
      if (!edited) msgId = null; // 디스코드에서 지운 경우 새로 올린다
    }
    if (!msgId) {
      if (m.status === 'CANCELED' || m.status === 'COMPLETED') return;
      const sent = await this.api<{ id: string }>('POST', `/channels/${ch}/messages`, { embeds: [embed], components });
      if (sent?.id) await this.prisma.match.update({ where: { id }, data: { discordMessageId: sent.id } });
    }
    // 인원이 처음 다 찼을 때 참가자를 부른다
    if (m.status === 'OPEN' && full && !m.discordFullAt) {
      const claim = await this.prisma.match.updateMany({ where: { id, discordFullAt: null }, data: { discordFullAt: new Date() } });
      if (claim.count) {
        const calls = await Promise.all(joined.map((p) => this.mention(p.user)));
        await this.api('POST', `/channels/${ch}/messages`, {
          content: `**${m.title}** 인원이 다 찼어요 (${joined.length}/${m.capacity}). 모여 주세요!\n${calls.join(' ')}\n${this.site}/matches/${m.id}`,
          allowed_mentions: { parse: ['users'] },
        });
      }
    }
  }

  /** 시작 시간이 바뀌면 모집 카드가 있는 채널에 참가자를 불러 알린다 */
  scheduleChanged(id: bigint, when: string) {
    this.fire('시간 변경 알림', async () => {
      const m = await this.prisma.match.findUnique({
        where: { id },
        include: { participants: { where: { entryStatus: { in: ['JOINED', 'WAITING'] } }, orderBy: { joinedAt: 'asc' }, include: { user: { select: { id: true, nickname: true, riotGameName: true, riotTagLine: true } } } } },
      });
      if (!m || m.parentId || m.kind === 'TOURNAMENT' || !m.discordNotify || !m.discordMessageId) return;
      const calls = await Promise.all(m.participants.map((p) => this.mention(p.user)));
      await this.api('POST', `/channels/${channelFor(m)}/messages`, {
        content: `**${m.title}** 시작 시간이 바뀌었어요: **${when}**${calls.length ? `\n${calls.join(' ')}` : ''}\n${this.site}/matches/${m.id}`,
        allowed_mentions: { parse: ['users'] },
      });
    });
  }

  /**
   * 디스코드 서버에서 라이엇 게임 이름과 같은 별명·이름을 가진 사람을 찾아 멘션한다.
   * 한 명만 맞을 때만 멘션하고, 못 찾으면 라이엇 ID를 굵게 쓴다. (서버 멤버 인텐트 필요)
   */
  private async mention(u: { id: bigint; nickname: string; riotGameName: string; riotTagLine: string }) {
    const fallback = `**${u.nickname}**`;
    if (!config.discord.guildId) return fallback;
    const key = `discord:member:${u.id}`;
    const hit = await this.cache.read<string>(key);
    if (hit.hit) return hit.value ? `<@${hit.value}>` : fallback;
    const norm = (s?: string | null) => (s || '').replace(/\s+/g, '').toLowerCase();
    const want = [norm(u.riotGameName), norm(`${u.riotGameName}#${u.riotTagLine}`)];
    let found: string | null = null;
    try {
      const list = (await this.api<any[]>('GET', `/guilds/${config.discord.guildId}/members/search?query=${encodeURIComponent(u.riotGameName.slice(0, 30))}&limit=10`)) || [];
      const match = list.filter((mm) => [mm.nick, mm.user?.global_name, mm.user?.username].some((n) => want.includes(norm(n))));
      if (match.length === 1) found = match[0].user.id;
    } catch (e) {
      this.log.warn(`멤버 찾기 실패: ${(e as Error).message}`);
      return fallback;
    }
    await this.cache.write(key, found, found ? 24 * 3600 : 3600);
    return found ? `<@${found}>` : fallback;
  }

  // ---------- 3. 팀 발표 ----------

  teamsLocked(matchId: bigint | string) {
    this.fire('팀 발표', () => this.postTeams(BigInt(matchId)));
  }

  private async postTeams(id: bigint) {
    const room = await this.prisma.match.findUnique({ where: { id }, include: { games: { orderBy: { gameNo: 'asc' }, select: { id: true } } } });
    if (!room || room.kind === 'PARTY' || !room.discordNotify) return;
    const ids = room.games.length ? room.games.map((c) => c.id) : [room.id];
    const embeds: any[] = [];
    for (const gid of ids) {
      const g = await this.prisma.match.findUnique({
        where: { id: gid },
        include: { participants: { where: { entryStatus: 'JOINED', team: { not: null } }, include: { user: { select: { nickname: true } } } } },
      });
      if (!g) continue;
      const side = (t: 'BLUE' | 'RED') =>
        g.participants
          .filter((p) => p.team === t)
          .sort((a, b) => LANE_ORDER.indexOf(a.position || '') - LANE_ORDER.indexOf(b.position || ''))
          .map((p) => `${p.position ? `\`${POSITION_LABEL[p.position as keyof typeof POSITION_LABEL] ?? p.position}\` ` : ''}${p.user.nickname}`)
          .join('\n') || '-';
      const sum = (t: 'BLUE' | 'RED') => (t === 'BLUE' ? g.blueMmrSum : g.redMmrSum);
      embeds.push({
        title: `팀 발표 · ${g.title}`.slice(0, 256),
        url: `${this.site}/matches/${room.id}`,
        color: NAVY,
        fields: [
          { name: `블루팀${sum('BLUE') ? ` (${sum('BLUE')})` : ''}`, value: side('BLUE'), inline: true },
          { name: `레드팀${sum('RED') ? ` (${sum('RED')})` : ''}`, value: side('RED'), inline: true },
          ...(g.tournamentCode ? [{ name: '대회 코드', value: `\`${g.tournamentCode}\`` }] : []),
        ],
      });
    }
    for (let i = 0; i < embeds.length; i += 10) await this.api('POST', `/channels/${channelFor(room)}/messages`, { embeds: embeds.slice(i, i + 10) });
  }

  // ---------- 4. 결과 게시 ----------

  resultApplied(matchId: bigint | string) {
    this.fire('결과 게시', () => this.postResult(BigInt(matchId)));
  }

  private async postResult(id: bigint) {
    const g = await this.prisma.match.findUnique({
      where: { id },
      include: {
        parent: { select: { id: true, discordNotify: true, kind: true, capacity: true } },
        _count: titleSelect._count,
        participants: { where: { result: { not: null } }, include: { user: { select: { nickname: true, mmr: true } } } },
        guestPlays: { where: { claimedById: null } },
      },
    });
    if (!g || !g.winnerTeam || !(g.parent ? g.parent.discordNotify : g.discordNotify)) return;
    const line = (p: (typeof g.participants)[number]) => {
      const kda = p.kills != null ? ` ${p.kills}/${p.deaths}/${p.assists}` : '';
      const d = p.mmrDelta ? ` (${p.mmrDelta > 0 ? '+' : ''}${p.mmrDelta})` : '';
      return `${p.user.nickname}${kda}${d}`;
    };
    const side = (t: 'BLUE' | 'RED') =>
      [
        ...g.participants.filter((p) => p.team === t).sort((a, b) => LANE_ORDER.indexOf(a.riotPosition || a.position || '') - LANE_ORDER.indexOf(b.riotPosition || b.position || '')).map(line),
        ...g.guestPlays.filter((x) => x.team === t).map((x) => `${x.gameName ? `${x.gameName}#${x.tagLine ?? ''}` : '게스트'}${x.kills != null ? ` ${x.kills}/${x.deaths}/${x.assists}` : ''} (게스트)`),
      ].join('\n') || '-';
    const win = g.winnerTeam;
    const lose = win === 'BLUE' ? 'RED' : 'BLUE';
    const name = (t: string) => (t === 'BLUE' ? '블루' : '레드');
    await this.api('POST', `/channels/${channelFor(g)}/messages`, {
      embeds: [
        {
          title: `결과 · ${seriesTitle(g)} — ${name(win)}팀 승리`.slice(0, 256),
          url: `${this.site}/matches/${g.id}`,
          color: win === 'BLUE' ? BLUE : RED,
          fields: [
            { name: `승리 (${name(win)})`, value: side(win).slice(0, 1024), inline: true },
            { name: `패배 (${name(lose)})`, value: side(lose).slice(0, 1024), inline: true },
          ],
          footer: { text: g.mapType === 'HOWLING_ABYSS' ? '칼바람 · 레이팅 변동 없음' : '괄호 안은 내전레이팅 변동' },
        },
      ],
    });
  }
}
