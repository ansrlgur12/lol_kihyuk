-- 공지사항에 12월 31일 패치노트를 올린다 (이미 올렸으면 내용만 새로 바꾼다)
-- 사용법 (server 폴더): bash prisma/fixes/apply.sh prisma/fixes/notice-2026-12-31.sql
SET NAMES utf8mb4;

SET @body = '<h2>새 기능</h2>
<ul>
<li><strong>5인 모집 종료</strong>: 자유랭크·칼바람 5인 모집에 ‘종료’ 버튼 추가(관리 메뉴, 방장·관리자). 전적·내전레이팅 반영 없이 종료, 디스코드 모집 카드도 ‘종료’로 변경.</li>
</ul>';
UPDATE notices SET body = @body, category = 'PATCH', updated_at = NOW(3) WHERE title = '[패치노트] 12월 31일 업데이트';
INSERT INTO notices (title, body, category, pinned, views, author_id, created_at, updated_at)
SELECT '[패치노트] 12월 31일 업데이트', @body, 'PATCH', 0, 0, (SELECT id FROM users WHERE role = 'ADMIN' ORDER BY id LIMIT 1), NOW(3), NOW(3)
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM notices WHERE title = '[패치노트] 12월 31일 업데이트');
