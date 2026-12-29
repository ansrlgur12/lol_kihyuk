-- 운영 봇 계정(로그인 아이디 juyeop_bot)을 봇으로 표시해 멤버 목록·관리자 명단·랭킹·통계에서 빼기
-- 사용법 (server 폴더): bash prisma/fixes/apply.sh prisma/fixes/bot-hide.sql
UPDATE users SET is_bot = 1, updated_at = NOW(3) WHERE login_id = 'juyeop_bot';
SELECT login_id, nickname, is_bot FROM users WHERE login_id = 'juyeop_bot';
