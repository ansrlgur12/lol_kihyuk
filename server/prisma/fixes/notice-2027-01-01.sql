-- 공지사항에 1월 1일 패치노트를 올린다 (이미 올렸으면 내용만 새로 바꾼다)
-- 사용법 (server 폴더): bash prisma/fixes/apply.sh prisma/fixes/notice-2027-01-01.sql
SET NAMES utf8mb4;

SET @body = '<h2>새 기능</h2>
<ul>
<li><strong>연승·연패 가산</strong>: 협곡 내전 3연승·3연패부터 내전레이팅 변동 30%, 5연속부터 50%, 10연속부터 100% 가산. 소수점은 반올림(예: 부 포지션 패배 -5 → 3연패 -7). 1월 1일 이후 반영하는 결과부터 적용.</li>
<li><strong>비밀번호 초기화(관리자)</strong>: 관리자 회원 관리에서 회원 비밀번호를 임시 비밀번호로 초기화. 초기화하면 그 회원의 로그인이 모두 풀리고, 임시 비밀번호로 로그인한 뒤 내 정보 ‘비밀번호 변경’에서 새로 설정.</li>
</ul>
<h2>변경</h2>
<ul>
<li>3판 2선 결과: 첫 경기도 ‘1경기’로 표시. 전적 탭·멤버 최근 경기·홈·디스코드 결과 게시 모두 적용.</li>
<li>챔피언 상세 목록: 올해 경기에도 연도 표시.</li>
<li>모바일 랭킹 카드: 순위와 닉네임이 겹치지 않게 칸 분리, 긴 닉네임 말줄임, 마스터 이상 티어도 한 줄에 표시, 연승·연패 유무와 관계없이 카드 모양 통일.</li>
</ul>
<h2>수정</h2>
<ul>
<li>진영을 바꿔 들어간 경기에서 실제 이긴 진영과 반대로 승리 팀이 표시되던 문제 수정. 리플레이의 실제 진영에 맞춰 팀 색 표시, 이미 저장된 경기도 바로잡음.</li>
</ul>';
UPDATE notices SET body = @body, category = 'PATCH', updated_at = NOW(3) WHERE title = '[패치노트] 1월 1일 업데이트';
INSERT INTO notices (title, body, category, pinned, views, author_id, created_at, updated_at)
SELECT '[패치노트] 1월 1일 업데이트', @body, 'PATCH', 0, 0, (SELECT id FROM users WHERE role = 'ADMIN' ORDER BY id LIMIT 1), NOW(3), NOW(3)
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM notices WHERE title = '[패치노트] 1월 1일 업데이트');
