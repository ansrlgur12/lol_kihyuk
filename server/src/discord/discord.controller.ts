import { Controller, ForbiddenException, HttpCode, Post, Req } from '@nestjs/common';
import { createPublicKey, verify } from 'crypto';
import type { Request } from 'express';
import { Public } from '../common/auth';
import { config } from '../common/config';
import { PrismaService } from '../prisma/prisma.service';
import { StatsService } from '../users/stats.service';
import { DiscordService, kstText } from './discord.service';
import { RiotService } from '../riot/riot.service';
import { seriesTitle, titleSelect } from '../matches/sides';

const NAVY = 0x14213d;
const GOLD = 0xc8a04e;
const TIER_KO: Record<string, string> = {
  IRON: '아이언', BRONZE: '브론즈', SILVER: '실버', GOLD: '골드', PLATINUM: '플래티넘', EMERALD: '에메랄드',
  DIAMOND: '다이아몬드', MASTER: '마스터', GRANDMASTER: '그랜드마스터', CHALLENGER: '챌린저',
};
const RANK_NUM: Record<string, string> = { I: '1', II: '2', III: '3', IV: '4' };

function tierText(tier?: string | null, rank?: string | null, lp?: number | null) {
  if (!tier) return '언랭';
  const t = TIER_KO[tier] || tier;
  if (['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(tier)) return `${t} ${lp ?? 0}LP`;
  return `${t} ${RANK_NUM[rank || ''] || ''}`.trim();
}

/** 디스코드 슬래시 명령 (/전적, /랭킹). 디스코드가 서명해서 보내므로 공개 키로 확인한다 */
@Controller('discord')
export class DiscordController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stats: StatsService,
    private readonly discord: DiscordService,
    private readonly riot: RiotService,
  ) {}

  private key = config.discord.publicKey
    ? createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(config.discord.publicKey, 'hex')]), format: 'der', type: 'spki' })
    : null;

  private verified(req: Request & { rawBody?: Buffer }) {
    const sig = req.headers['x-signature-ed25519'];
    const ts = req.headers['x-signature-timestamp'];
    if (!this.key || typeof sig !== 'string' || typeof ts !== 'string' || !req.rawBody) return false;
    try {
      return verify(null, Buffer.concat([Buffer.from(ts), req.rawBody]), this.key, Buffer.from(sig, 'hex'));
    } catch {
      return false;
    }
  }

  @Public()
  @Post('interactions')
  @HttpCode(200)
  async interactions(@Req() req: Request & { rawBody?: Buffer }) {
    if (!this.verified(req)) throw new ForbiddenException('invalid request signature');
    const body: any = req.body;
    if (body?.type === 1) return { type: 1 }; // PING
    // 환영 채널 '별명 설정' 버튼 → 라이엇 ID 입력창
    if (body?.type === 3 && String(body.data?.custom_id || '').startsWith('setnick')) {
      const role = String(body.data.custom_id).split(':')[1] || '';
      return {
        type: 9,
        data: {
          custom_id: `setnick_modal:${role}`,
          title: '별명 설정',
          components: [{ type: 1, components: [{ type: 4, custom_id: 'riotid', label: '라이엇 ID (이름#태그)', style: 1, min_length: 3, max_length: 40, required: true }] }],
        },
      };
    }
    // 입력창 제출 → 서버 별명 변경 + 역할 부여 (처리는 뒤에서 하고 결과는 본인에게만 보인다)
    if (body?.type === 5 && String(body.data?.custom_id || '').startsWith('setnick_modal')) {
      void this.setNick(body);
      return { type: 5, data: { flags: 64 } };
    }
    if (body?.type !== 2) return { type: 4, data: { content: '지원하지 않는 요청이에요', flags: 64 } };
    const name = body.data?.name;
    try {
      if (name === '랭킹') return { type: 4, data: { embeds: [await this.ranking()] } };
      if (name === '전적') {
        const q = String(body.data?.options?.find((o: any) => o.name === '라이엇id')?.value || '');
        return { type: 4, data: await this.record(q) };
      }
    } catch (e) {
      return { type: 4, data: { content: `불러오지 못했어요: ${(e as Error).message}`, flags: 64 } };
    }
    return { type: 4, data: { content: '모르는 명령이에요', flags: 64 } };
  }

  private async setNick(body: any) {
    const reply = (content: string) =>
      this.discord.api('PATCH', `/webhooks/${body.application_id}/${body.token}/messages/@original`, { content }).catch(() => undefined);
    try {
      const role = String(body.data.custom_id).split(':')[1] || '';
      const input = body.data.components?.[0]?.components?.[0]?.value;
      const raw = String(input || '').trim().replace(/\s*#\s*/, '#');
      const m = /^(.+)#([^#]+)$/.exec(raw);
      if (!m) return reply('라이엇 ID를 이름#태그 형식으로 적어 주세요.');
      let [name, tag] = [m[1].trim(), m[2].trim()];
      // 라이엇 계정으로 확인해 대소문자를 맞춘다. 라이엇 API가 안 되면 적은 그대로 쓴다
      const acc = await Promise.race([this.riot.accountByRiotId(name, tag).catch(() => undefined), new Promise<undefined>((ok) => setTimeout(() => ok(undefined), 4000))]);
      if (acc === null) return reply(`라이엇 ID **${name}#${tag}**를 찾지 못했어요. 다시 확인해 주세요.`);
      if (acc?.gameName) [name, tag] = [acc.gameName, acc.tagLine];
      const nick = `${name}#${tag}`.slice(0, 32);
      const guild = body.guild_id;
      const userId = body.member?.user?.id;
      if (!guild || !userId) return reply('서버 안에서만 쓸 수 있어요.');
      let nickOk = true;
      try {
        await this.discord.api('PATCH', `/guilds/${guild}/members/${userId}`, { nick });
      } catch {
        nickOk = false;
      }
      let roleOk = true;
      if (role) {
        try {
          await this.discord.api('PUT', `/guilds/${guild}/members/${userId}/roles/${role}`);
        } catch {
          roleOk = false;
        }
      }
      if (!nickOk && !roleOk) return reply('봇에게 별명·역할을 바꿀 권한이 없어요. 관리자에게 알려 주세요.');
      if (!nickOk) return reply(`역할은 받았지만 별명은 바꾸지 못했어요. 서버 주인은 봇이 별명을 바꿀 수 없어요. 직접 **${nick}**(으)로 바꿔 주세요.`);
      if (!roleOk) return reply(`서버 별명을 **${nick}**(으)로 바꿨어요. 역할은 주지 못했어요. 관리자에게 알려 주세요.`);
      return reply(`서버 별명을 **${nick}**(으)로 바꿨어요.`);
    } catch (e) {
      return reply(`처리하지 못했어요: ${(e as Error).message}`);
    }
  }

  private site() {
    return (config.appOrigins[0] || '').replace(/\/$/, '');
  }

  private async ranked() {
    const rec = await this.stats.riftRecords();
    const r = (id: bigint) => rec.get(id.toString()) ?? { games: 0, wins: 0 };
    const users = (await this.prisma.user.findMany({ where: { status: 'ACTIVE', isBot: false } })).sort((a, b) => b.mmr - a.mmr || r(b.id).wins - r(a.id).wins || Number(a.id - b.id));
    return { users: users.filter((u) => r(u.id).games >= config.rankingMinGames), r };
  }

  private async ranking() {
    const { users, r } = await this.ranked();
    const lines = users.slice(0, 10).map((u, i) => {
      const x = r(u.id);
      return `**${i + 1}.** ${u.nickname} · ${u.mmr} · ${x.wins}승 ${x.games - x.wins}패`;
    });
    return {
      title: '내전레이팅 TOP 10',
      url: `${this.site()}/ranking`,
      color: GOLD,
      description: lines.join('\n') || `아직 ${config.rankingMinGames}판 이상 치른 회원이 없어요.`,
      footer: { text: `협곡 내전 ${config.rankingMinGames}판 이상` },
    };
  }

  private async record(q: string) {
    const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
    const want = norm(q);
    if (!want) return { content: '라이엇 ID를 적어 주세요. 예: /전적 이름#태그', flags: 64 };
    const all = await this.prisma.user.findMany({ where: { status: 'ACTIVE', isBot: false } });
    const exact = all.filter((u) => norm(`${u.riotGameName}#${u.riotTagLine}`) === want || norm(u.riotGameName) === want);
    const list = exact.length ? exact : all.filter((u) => norm(`${u.riotGameName}#${u.riotTagLine}`).includes(want));
    if (!list.length) return { content: `"${q}" 회원을 찾지 못했어요.`, flags: 64 };
    if (list.length > 1) return { content: `여러 명이 찾아졌어요: ${list.slice(0, 10).map((u) => u.nickname).join(', ')}`, flags: 64 };
    const u = list[0];
    const { users, r } = await this.ranked();
    const rank = users.findIndex((x) => x.id === u.id);
    const x = r(u.id);
    const recent = await this.prisma.matchParticipant.findMany({
      where: { userId: u.id, result: { not: null }, match: { status: 'COMPLETED' } },
      orderBy: [{ match: { completedAt: 'desc' } }, { matchId: 'desc' }],
      take: 5,
      include: { match: { select: { ...titleSelect, mapType: true, completedAt: true } } },
    });
    const recentText = recent
      .map((p) => {
        const kda = p.kills != null ? ` ${p.kills}/${p.deaths}/${p.assists}` : '';
        const d = p.mmrDelta ? ` (${p.mmrDelta > 0 ? '+' : ''}${p.mmrDelta})` : '';
        const when = p.match.completedAt ? `${kstText(p.match.completedAt)} ` : '';
        return `${p.result === 'WIN' ? '승' : '패'} · ${when}${seriesTitle(p.match)}${p.match.mapType === 'HOWLING_ABYSS' ? ' (칼바람)' : ''}${kda}${d}`;
      })
      .join('\n');
    return {
      embeds: [
        {
          title: u.nickname,
          url: `${this.site()}/members/${u.id}`,
          color: NAVY,
          fields: [
            { name: '내전레이팅', value: `${u.mmr}${rank >= 0 ? ` (${rank + 1}위)` : ''}`, inline: true },
            { name: '협곡 내전', value: `${x.wins}승 ${x.games - x.wins}패${x.games ? ` · 승률 ${Math.round((x.wins / x.games) * 100)}%` : ''}`, inline: true },
            { name: '티어', value: `현재 ${tierText(u.soloTier, u.soloRank, u.soloLp)} · 최고 ${u.peakTier ? tierText(u.peakTier, u.peakRank, u.peakLp) : '-'}`, inline: false },
            { name: '최근 경기', value: (recentText || '아직 치른 내전이 없어요.').slice(0, 1024) },
          ],
        },
      ],
    };
  }
}
