#!/usr/bin/env bash
# 디스코드 봇 설정을 server/.env에 넣는다. server 폴더에서: bash scripts/discord-env.sh
# 값은 화면에 묻는 대로 붙여 넣으면 되고, 토큰은 입력해도 화면에 보이지 않아요.
set -e
cd "$(dirname "$0")/.."
touch .env
read -r -p "Application ID: " APP_ID
read -r -p "Public Key: " PUBLIC_KEY
read -r -s -p "Bot Token (입력해도 안 보여요): " BOT_TOKEN; echo
read -r -p "디스코드 서버 ID: " GUILD_ID
read -r -p "알림 채널 ID: " CHANNEL_ID
cp .env ".env.bak.$(date +%Y%m%d%H%M%S)"
set_kv() {
  local key="$1" val="$2"
  grep -v "^${key}=" .env > .env.tmp || true
  printf '%s=%s\n' "$key" "$val" >> .env.tmp
  mv .env.tmp .env
}
set_kv DISCORD_APP_ID "$APP_ID"
set_kv DISCORD_PUBLIC_KEY "$PUBLIC_KEY"
set_kv DISCORD_BOT_TOKEN "$BOT_TOKEN"
set_kv DISCORD_GUILD_ID "$GUILD_ID"
set_kv DISCORD_CHANNEL_ID "$CHANNEL_ID"
chmod 600 .env
echo "server/.env에 디스코드 설정 5개를 넣었어요 (이전 파일은 .env.bak.* 로 남겨 뒀어요)"
