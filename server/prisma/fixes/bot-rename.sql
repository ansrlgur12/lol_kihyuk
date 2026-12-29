-- 운영 봇 계정(로그인 아이디 juyeop_bot) 라이엇 ID 표시를 JUYEOP#LOL → JUYEOP.LOL#AI 로 변경
-- 사용법 (server 폴더): bash prisma/fixes/apply.sh prisma/fixes/bot-rename.sql
SET NAMES utf8mb4;
UPDATE users SET nickname = 'JUYEOP.LOL#AI', riot_game_name = 'JUYEOP.LOL', riot_tag_line = 'AI', updated_at = NOW(3) WHERE login_id = 'juyeop_bot';
SELECT login_id, nickname FROM users WHERE login_id = 'juyeop_bot';
