#!/usr/bin/env bash
# 사용법: bash prisma/fixes/apply.sh prisma/fixes/<파일>.sql   (server 폴더에서)
# server/.env의 DATABASE_URL로 접속해서, 먼저 홈 폴더에 백업을 만들고 SQL을 실행한다.
set -euo pipefail
cd "$(dirname "$0")/../.."
FILE="${1:?실행할 SQL 파일을 적어 주세요}"
URL=$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'")
re='^mysql://([^:]+):([^@]*)@([^:/]+)(:([0-9]+))?/([^?]+)'
[[ $URL =~ $re ]] || { echo "DATABASE_URL을 읽지 못했어요"; exit 1; }
DB_USER=$(printf '%b' "${BASH_REMATCH[1]//%/\\x}")
export MYSQL_PWD=$(printf '%b' "${BASH_REMATCH[2]//%/\\x}")
DB_HOST=${BASH_REMATCH[3]}
DB_PORT=${BASH_REMATCH[5]:-3306}
DB_NAME=${BASH_REMATCH[6]}
BACKUP=~/${DB_NAME}-backup-$(date +%Y%m%d-%H%M%S).sql
mysqldump -u "$DB_USER" -h "$DB_HOST" -P "$DB_PORT" --single-transaction --no-tablespaces "$DB_NAME" > "$BACKUP"
echo "백업: $BACKUP"
mysql -u "$DB_USER" -h "$DB_HOST" -P "$DB_PORT" "$DB_NAME" < "$FILE"
echo "실행 끝: $FILE"
