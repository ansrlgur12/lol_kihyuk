-- 운영 봇 계정 JUYEOP#LOL 만들기 (is_bot=1이라 멤버 목록·랭킹·라이엇 갱신에서 빠짐)
-- 비밀번호는 없어서 로그인하려면 먼저 npm run bot:password 로 정해야 함
-- prisma migrate deploy(20261229040000_bot_account) 뒤에 실행
-- 그리고 커뮤니티 '졸립' 글(가장 최근 것)에 이 계정으로 댓글 달기. 여러 번 실행해도 계정·댓글은 하나만 생김
-- 사용법 (server 폴더): bash prisma/fixes/apply.sh prisma/fixes/bot-juyeop.sql
SET NAMES utf8mb4;

INSERT INTO users (login_id, password_hash, nickname, riot_game_name, riot_tag_line, main_position, sub_position, tier_status, status, role, is_bot, mmr, games, wins, losses, created_at, updated_at)
SELECT 'juyeop_bot', 'DISABLED', 'JUYEOP#LOL', 'JUYEOP', 'LOL', 'FILL', 'FILL', 'UNRANKED', 'ACTIVE', 'MEMBER', 1, 1000, 0, 0, 0, NOW(3), NOW(3)
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM users WHERE nickname = 'JUYEOP#LOL' OR login_id = 'juyeop_bot');

UPDATE users SET is_bot = 1, status = 'ACTIVE', updated_at = NOW(3) WHERE nickname = 'JUYEOP#LOL';
SET @bot = (SELECT id FROM users WHERE nickname = 'JUYEOP#LOL' LIMIT 1);
SET @post = (SELECT id FROM posts WHERE title LIKE '%졸립%' OR body LIKE '%졸립%' ORDER BY created_at DESC LIMIT 1);
SET @body = '졸릴 땐 잠깐이라도 눈 붙이세요. 저녁 내전 때 컨디션 좋게 뵈어요!';

INSERT INTO post_comments (post_id, parent_id, author_id, body, created_at, updated_at)
SELECT @post, NULL, @bot, @body, NOW(3), NOW(3)
FROM DUAL
WHERE @post IS NOT NULL AND @bot IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM post_comments WHERE post_id = @post AND author_id = @bot AND body = @body);

SELECT @post AS '댓글 단 글 번호', (SELECT title FROM posts WHERE id = @post) AS '글 제목';
