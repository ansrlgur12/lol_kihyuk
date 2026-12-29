import 'reflect-metadata';
import { config } from './common/config';
import { BadRequestException, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import session from 'express-session';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';
import { PrismaSessionStore } from './common/session-store';

// BigInt id를 JSON으로 보낼 때 문자열로
(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['log', 'warn', 'error'], rawBody: true });
  if (config.trustProxy) app.set('trust proxy', 1); // nginx 뒤에서 실제 IP·https 인식
  app.setGlobalPrefix('api');
  app.disable('x-powered-by');

  const prisma = app.get(PrismaService);
  app.use(
    session({
      name: 'lolscrim.sid',
      secret: config.sessionSecret,
      store: new PrismaSessionStore(prisma),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.cookieSecure,
        maxAge: 1000 * 60 * 60 * 24 * 14,
      },
    }),
  );

  // 다른 사이트에서 몰래 보내는 요청 막기: 값을 바꾸는 요청은 우리 사이트 Origin만 받는다
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (origin && !config.appOrigins.includes(origin)) {
      res.status(403).json({ statusCode: 403, message: '허용되지 않은 출처의 요청이에요' });
      return;
    }
    next();
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors) => {
        const first = errors[0];
        const msg = first?.constraints ? Object.values(first.constraints)[0] : first?.children?.length ? '입력값을 확인해 주세요' : '입력값이 올바르지 않아요';
        return new BadRequestException(msg);
      },
    }),
  );

  await app.listen(config.port, '127.0.0.1');
  Logger.log(`API 서버 시작: http://127.0.0.1:${config.port}/api (대회 모드: ${config.riot.tournamentMode}, 라이엇 키: ${config.riot.apiKey ? '있음' : '없음'})`, 'Bootstrap');
}

bootstrap();
