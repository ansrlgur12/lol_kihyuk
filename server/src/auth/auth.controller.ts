import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import bcrypt from 'bcryptjs';
import type { Position, User } from '@prisma/client';
import { AllowPending, CurrentUser, Public } from '../common/auth';
import { SimpleRateLimiter } from '../common/rate-limit';
import { parseRiotId, selfUser } from '../common/serialize';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { POSITION_LABEL } from '../domain/positions';
import { RiotService } from '../riot/riot.service';
import { DdragonService } from '../riot/ddragon.service';
import { initialMmrOfUser } from '../domain/mmr';
import { ChangePasswordDto, ConsentDto, LoginDto, peakTierData, RiotLookupDto, SignupDto, WithdrawDto } from './auth.dto';
import { CONSENT_VERSION } from '../common/config';
import { randomBytes } from 'crypto';

const loginLimiter = new SimpleRateLimiter(8, 10 * 60_000);
const lookupLimiter = new SimpleRateLimiter(15, 60_000);
const signupLimiter = new SimpleRateLimiter(20, 60 * 60_000);

function regenerate(req: Request): Promise<void> {
  return new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
}
function save(req: Request): Promise<void> {
  return new Promise((resolve, reject) => req.session.save((err) => (err ? reject(err) : resolve())));
}

@Controller('auth')
export class AuthController {
  constructor(private readonly prisma: PrismaService, private readonly riot: RiotService, private readonly dd: DdragonService, private readonly push: PushService) {}

  /** 가입 화면에서 라이엇 ID를 미리 조회해 티어와 초기 내전MMR을 보여 준다. */
  @Public()
  @Post('riot-lookup')
  @HttpCode(200)
  async lookup(@Body() dto: RiotLookupDto, @Req() req: Request) {
    lookupLimiter.check(req.ip || 'ip');
    const parsed = parseRiotId(dto.riotId);
    if (!parsed) throw new BadRequestException('라이엇 ID는 닉네임#태그 형식으로 적어 주세요');
    const r = await this.riot.lookupTier(parsed.gameName, parsed.tagLine);
    let profile: { profileIcon: string; level: number } | null = null;
    if (r.account) {
      const s = await this.riot.summoner(r.account.puuid).catch(() => null);
      if (s) profile = { profileIcon: await this.dd.profileIcon(s.profileIconId), level: s.summonerLevel };
    }
    return {
      exists: r.exists,
      profileIcon: profile?.profileIcon ?? null,
      level: profile?.level ?? null,
      riotId: r.account ? `${r.account.gameName}#${r.account.tagLine}` : `${parsed.gameName}#${parsed.tagLine}`,
      tierStatus: r.tierStatus,
      tier: r.tier,
      rank: r.rank,
      lp: r.lp,
      wins: r.wins,
      losses: r.losses,
      initialMmr: r.initialMmr,
      error: r.error,
    };
  }

  @Public()
  @Post('signup')
  async signup(@Body() dto: SignupDto, @Req() req: Request) {
    signupLimiter.check(req.ip || 'ip', '가입 신청이 너무 많아요. 나중에 다시 시도해 주세요');
    const parsed = parseRiotId(dto.riotId);
    if (!parsed) throw new BadRequestException('라이엇 ID는 닉네임#태그 형식으로 적어 주세요');
    if (dto.mainPosition === dto.subPosition && dto.mainPosition !== 'FILL') {
      throw new BadRequestException('주 포지션과 부 포지션을 다르게 골라 주세요');
    }
    const dup = await this.prisma.user.findUnique({ where: { loginId: dto.loginId }, select: { id: true } });
    if (dup) throw new ConflictException('이미 쓰는 아이디예요');

    const look = await this.riot.lookupTier(parsed.gameName, parsed.tagLine, true);
    if (look.exists === false) throw new BadRequestException('라이엇 ID를 찾을 수 없어요. 닉네임#태그를 다시 확인해 주세요');
    const gameName = look.account?.gameName || parsed.gameName;
    const tagLine = look.account?.tagLine || parsed.tagLine;

    const riotDup = await this.prisma.user.findFirst({
      where: {
        OR: [
          { riotGameName: gameName, riotTagLine: tagLine },
          ...(look.account ? [{ riotPuuid: look.account.puuid }] : []),
        ],
      },
      select: { id: true },
    });
    if (riotDup) throw new ConflictException('이 라이엇 계정으로 이미 가입한 회원이 있어요');

    const user = await this.prisma.user.create({
      data: {
        loginId: dto.loginId,
        passwordHash: await bcrypt.hash(dto.password, 10),
        nickname: `${gameName}#${tagLine}`,
        riotGameName: gameName,
        riotTagLine: tagLine,
        riotPuuid: look.account?.puuid ?? null,
        mainPosition: dto.mainPosition as Position,
        subPosition: dto.subPosition as Position,
        ...peakTierData(dto.peakTier, dto.peakRank, dto.peakLp),
        profileIconId: look.account ? ((await this.riot.summoner(look.account.puuid).catch(() => null))?.profileIconId ?? null) : null,
        soloTier: (look.tier as any) ?? null,
        soloRank: (look.rank as any) ?? null,
        soloLp: look.lp,
        tierStatus: look.tierStatus,
        tierCheckedAt: new Date(),
        mmr: initialMmrOfUser({ soloTier: look.tier, soloRank: look.rank, soloLp: look.lp, ...peakTierData(dto.peakTier, dto.peakRank, dto.peakLp) }),
        status: 'PENDING',
        termsAgreedAt: new Date(),
        privacyAgreedAt: new Date(),
        recordsConsentAt: new Date(),
        consentVersion: CONSENT_VERSION,
      },
    });
    this.push.adminRequest('가입 신청', `${user.nickname} · 주 ${POSITION_LABEL[user.mainPosition as keyof typeof POSITION_LABEL] ?? user.mainPosition}`, 'pending');
    await regenerate(req);
    req.session.userId = user.id.toString();
    await save(req);
    return { user: selfUser(user), tierLookup: { tierStatus: look.tierStatus, error: look.error } };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const key = `${req.ip}:${dto.loginId.toLowerCase()}`;
    loginLimiter.check(key, '로그인 실패가 많아요. 10분 뒤 다시 시도해 주세요');
    const user = await this.prisma.user.findUnique({ where: { loginId: dto.loginId } });
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('아이디나 비밀번호가 맞지 않아요');
    }
    loginLimiter.reset(key);
    if (user.status === 'SUSPENDED') throw new UnauthorizedException(`정지된 계정이에요${user.rejectReason ? ` (사유: ${user.rejectReason})` : ''}`);
    if (user.status === 'LEFT') throw new UnauthorizedException('탈퇴한 계정이에요');
    await regenerate(req);
    req.session.userId = user.id.toString();
    if (dto.remember) req.session.cookie.maxAge = 1000 * 60 * 60 * 24 * 30;
    else req.session.cookie.expires = false as any; // 브라우저를 닫으면 로그아웃
    await save(req);
    return { user: selfUser(user) };
  }

  @AllowPending()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request) {
    await new Promise<void>((resolve) => req.session.destroy(() => resolve()));
    return { ok: true };
  }

  @AllowPending()
  @Get('me')
  me(@CurrentUser() user: User) {
    return { user: selfUser(user) };
  }

  /** 약관이 바뀌었거나 예전에 가입한 회원이 다시 동의 */
  @AllowPending()
  @Post('consent')
  @HttpCode(200)
  async consent(@CurrentUser() user: User, @Body() _dto: ConsentDto) {
    const now = new Date();
    const u = await this.prisma.user.update({
      where: { id: user.id },
      data: { termsAgreedAt: now, privacyAgreedAt: now, recordsConsentAt: now, consentVersion: CONSENT_VERSION },
    });
    return { user: selfUser(u) };
  }

  /**
   * 회원 탈퇴: 로그인 정보와 라이엇 계정 정보를 지우고 "탈퇴한 회원"으로 바꾼다.
   * 다른 회원의 전적이 맞도록 내전 기록 숫자(승패·점수 변동)는 이름 없이 남긴다.
   */
  @AllowPending()
  @Post('withdraw')
  @HttpCode(200)
  async withdraw(@CurrentUser() user: User, @Body() dto: WithdrawDto, @Req() req: Request) {
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) throw new BadRequestException('비밀번호가 맞지 않아요');
    if (user.role === 'ADMIN') {
      const admins = await this.prisma.user.count({ where: { role: 'ADMIN', status: 'ACTIVE', NOT: { id: user.id } } });
      if (!admins) throw new BadRequestException('마지막 관리자는 탈퇴할 수 없어요. 다른 관리자를 먼저 지정해 주세요');
    }
    const tag = user.id.toString();
    await this.prisma.$transaction([
      this.prisma.nicknameRequest.deleteMany({ where: { userId: user.id } }),
      this.prisma.peakTierRequest.deleteMany({ where: { userId: user.id } }),
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          status: 'LEFT',
          role: 'MEMBER',
          loginId: `left_${tag}`,
          passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 10),
          nickname: `탈퇴한 회원#${tag}`,
          riotGameName: '탈퇴한 회원',
          riotTagLine: tag.slice(-8),
          riotPuuid: null,
          soloTier: null,
          soloRank: null,
          soloLp: null,
          tierStatus: 'FAILED',
          rejectReason: null,
        },
      }),
    ]);
    await new Promise<void>((resolve) => req.session.destroy(() => resolve()));
    return { ok: true };
  }

  @AllowPending()
  @Post('password')
  @HttpCode(200)
  async changePassword(@CurrentUser() user: User, @Body() dto: ChangePasswordDto) {
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('지금 비밀번호가 맞지 않아요');
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(dto.newPassword, 10) } });
    return { ok: true };
  }
}
