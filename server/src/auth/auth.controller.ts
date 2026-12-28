import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import bcrypt from 'bcryptjs';
import type { Position, User } from '@prisma/client';
import { AllowPending, CurrentUser, Public } from '../common/auth';
import { SimpleRateLimiter } from '../common/rate-limit';
import { parseRiotId, selfUser } from '../common/serialize';
import { PrismaService } from '../prisma/prisma.service';
import { RiotService } from '../riot/riot.service';
import { ChangePasswordDto, LoginDto, RiotLookupDto, SignupDto } from './auth.dto';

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
  constructor(private readonly prisma: PrismaService, private readonly riot: RiotService) {}

  /** 가입 화면에서 라이엇 ID를 미리 조회해 티어와 초기 내전MMR을 보여 준다. */
  @Public()
  @Post('riot-lookup')
  @HttpCode(200)
  async lookup(@Body() dto: RiotLookupDto, @Req() req: Request) {
    lookupLimiter.check(req.ip || 'ip');
    const parsed = parseRiotId(dto.riotId);
    if (!parsed) throw new BadRequestException('라이엇 ID는 닉네임#태그 형식으로 적어 주세요');
    const r = await this.riot.lookupTier(parsed.gameName, parsed.tagLine);
    return {
      exists: r.exists,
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
    const nickname = dto.nickname.trim();

    const dup = await this.prisma.user.findFirst({
      where: { OR: [{ loginId: dto.loginId }, { nickname }] },
      select: { loginId: true, nickname: true },
    });
    if (dup?.loginId === dto.loginId) throw new ConflictException('이미 쓰는 아이디예요');
    if (dup?.nickname === nickname) throw new ConflictException('이미 쓰는 닉네임이에요');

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
        nickname,
        riotGameName: gameName,
        riotTagLine: tagLine,
        riotPuuid: look.account?.puuid ?? null,
        mainPosition: dto.mainPosition as Position,
        subPosition: dto.subPosition as Position,
        soloTier: (look.tier as any) ?? null,
        soloRank: (look.rank as any) ?? null,
        soloLp: look.lp,
        tierStatus: look.tierStatus,
        tierCheckedAt: new Date(),
        mmr: look.initialMmr,
        status: 'PENDING',
      },
    });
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
