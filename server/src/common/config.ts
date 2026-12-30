import 'dotenv/config';

function str(name: string, fallback = ''): string {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}
function int(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && process.env[name] !== '' && process.env[name] !== undefined ? v : fallback;
}
function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

/** 약관·개인정보처리방침을 바꾸면 이 값을 올린다. 다르면 다음 로그인 때 다시 동의를 받는다. */
export const CONSENT_VERSION = '2026-12-28';

export type TournamentMode = 'disabled' | 'stub' | 'production';

export const config = {
  port: int('PORT', 4000),
  nodeEnv: str('NODE_ENV', 'development'),
  sessionSecret: str('SESSION_SECRET', 'dev-only-change-me'),
  cookieSecure: bool('COOKIE_SECURE', false),
  trustProxy: bool('TRUST_PROXY', true),
  /** 쉼표로 여러 개. 값을 바꾸는 요청(POST 등)은 이 Origin에서 온 것만 받는다. */
  appOrigins: str('APP_ORIGIN', 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  rankingMinGames: int('RANKING_MIN_GAMES', 5),
  /** 웹 푸시 (npm run push:keys 가 .env에 만든다. 비우면 꺼짐) */
  push: {
    publicKey: str('VAPID_PUBLIC_KEY'),
    privateKey: str('VAPID_PRIVATE_KEY'),
  },
  /** 디스코드 봇 (비우면 꺼짐). 토큰·키는 .env로만 받는다 */
  discord: {
    botToken: str('DISCORD_BOT_TOKEN'),
    appId: str('DISCORD_APP_ID'),
    publicKey: str('DISCORD_PUBLIC_KEY'),
    guildId: str('DISCORD_GUILD_ID'),
    channelId: str('DISCORD_CHANNEL_ID'),
    /** 방 종류별 알림 채널 (비우면 DISCORD_CHANNEL_ID) */
    scrimChannelId: str('DISCORD_CHANNEL_SCRIM'),
    flexChannelId: str('DISCORD_CHANNEL_FLEX'),
    aramChannelId: str('DISCORD_CHANNEL_ARAM'),
    /** 공지사항 채널 (비우면 공지는 디스코드에 안 올림) */
    noticeChannelId: str('DISCORD_CHANNEL_NOTICE'),
  },
  riot: {
    apiKey: str('RIOT_API_KEY'),
    platform: str('RIOT_PLATFORM', 'kr'), // league-v4, summoner-v4, spectator-v5 ...
    region: str('RIOT_REGION', 'asia'), // account-v1, match-v5
    rateLimits: str('RIOT_RATE_LIMITS', '20:1,100:120'),
    recentMatchCount: int('RIOT_RECENT_MATCH_COUNT', 10),
    liveCheckBatch: int('RIOT_LIVE_CHECK_BATCH', 25),
    ddragonLang: str('DDRAGON_LANG', 'ko_KR'),
    tournamentMode: (str('RIOT_TOURNAMENT_MODE', 'disabled') as TournamentMode),
    tournamentHost: str('RIOT_TOURNAMENT_HOST', 'americas'),
    tournamentRegion: str('RIOT_TOURNAMENT_REGION', 'KR'),
    tournamentCallbackUrl: str('RIOT_TOURNAMENT_CALLBACK_URL', 'https://lol.kihyuk.site/api/riot/tournament-callback'),
    /** 로컬 시험용. 비워 두면 https://{route}.api.riotgames.com 을 쓴다. */
    testBaseUrl: str('RIOT_TEST_BASE_URL'),
  },
};

if (config.nodeEnv === 'production' && config.sessionSecret === 'dev-only-change-me') {
  throw new Error('SESSION_SECRET 환경 변수를 설정하세요');
}
