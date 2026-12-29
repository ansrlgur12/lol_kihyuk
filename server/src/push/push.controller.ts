import { BadRequestException, Body, Controller, Get, Post } from '@nestjs/common';
import type { User } from '@prisma/client';
import { CurrentUser } from '../common/auth';
import { PushService } from './push.service';

@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('key')
  key() {
    return { publicKey: this.push.publicKey };
  }

  @Post('subscribe')
  async subscribe(@CurrentUser() user: User, @Body() body: any) {
    const endpoint = body?.endpoint;
    const p256dh = body?.keys?.p256dh;
    const auth = body?.keys?.auth;
    if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 500) throw new BadRequestException('잘못된 구독 정보예요');
    if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) throw new BadRequestException('잘못된 구독 정보예요');
    await this.push.subscribe(user.id, { endpoint, keys: { p256dh, auth } });
    return { ok: true };
  }

  @Post('unsubscribe')
  async unsubscribe(@CurrentUser() user: User, @Body() body: any) {
    if (typeof body?.endpoint === 'string') await this.push.unsubscribe(user.id, body.endpoint);
    return { ok: true };
  }
}
