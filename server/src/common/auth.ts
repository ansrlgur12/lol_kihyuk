import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CONSENT_VERSION } from './config';

export const IS_PUBLIC = 'isPublic';
export const ALLOW_PENDING = 'allowPending';
export const ADMIN_ONLY = 'adminOnly';

/** 로그인 없이 부를 수 있는 API */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** 승인 대기·거절 회원도 부를 수 있는 API (내 정보, 로그아웃) */
export const AllowPending = () => SetMetadata(ALLOW_PENDING, true);
/** 관리자만 */
export const AdminOnly = () => SetMetadata(ADMIN_ONLY, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): User => {
  return ctx.switchToHttp().getRequest().user;
});

/**
 * 모든 API에 걸리는 기본 가드.
 * 세션의 회원을 매번 DB에서 읽어서, 정지·권한 변경이 바로 반영되게 한다.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const userId: string | undefined = req.session?.userId;
    if (!userId) throw new UnauthorizedException({ code: 'LOGIN_REQUIRED', message: '로그인이 필요해요' });

    const user = await this.prisma.user.findUnique({ where: { id: BigInt(userId) } });
    if (!user) {
      req.session.destroy(() => undefined);
      throw new UnauthorizedException({ code: 'LOGIN_REQUIRED', message: '로그인이 필요해요' });
    }
    req.user = user;

    const allowPending = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING, targets);
    if (user.status !== 'ACTIVE' && !allowPending) {
      throw new ForbiddenException({ code: 'NOT_ACTIVE', message: '관리자 승인 후 이용할 수 있어요' });
    }
    // 동의하지 않은 회원은 동의할 때까지 다른 회원 정보를 보지 못한다
    if (!allowPending && user.consentVersion !== CONSENT_VERSION) {
      throw new ForbiddenException({ code: 'CONSENT_REQUIRED', message: '이용약관과 개인정보처리방침에 동의해 주세요' });
    }
    if (this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY, targets) && user.role !== 'ADMIN') {
      throw new ForbiddenException({ code: 'ADMIN_ONLY', message: '관리자만 할 수 있어요' });
    }
    return true;
  }
}
