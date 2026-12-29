-- 공지사항에 12월 29일 패치노트를 올린다 (이미 올렸으면 내용만 새로 바꾼다)
-- 사용법 (server 폴더): bash prisma/fixes/apply.sh prisma/fixes/notice-2026-12-29.sql
SET NAMES utf8mb4;

SET @body = '<h2>새 기능</h2>
<ul>
<li><strong>전적 탭</strong>: 끝난 내전을 최신순으로 볼 수 있어요. 전체·협곡·칼바람으로 나눠 볼 수 있어요.</li>
<li><strong>패치노트</strong>: 홈 ‘현재 패치’ 아래 ‘패치노트 보러가기’를 누르면 라이엇 공식 패치노트의 챔피언 변경을 상향·하향·조정으로 나눠 챔피언·스킬 아이콘과 함께 보여 줘요. 3시간마다 자동으로 최신 버전을 가져와요.</li>
<li><strong>새 모집 알림</strong>: 화면 위 오른쪽 종 버튼을 누르면 켜져요. 내전·자유랭크·칼바람 상관없이 새 모집 방이 열리면 폰과 PC로 알림이 와요. 아이폰은 사파리에서 공유 → ‘홈 화면에 추가’를 한 뒤, 그 아이콘으로 열어야 종 버튼이 보여요.</li>
<li><strong>디스코드 연동</strong>: 모집 방이 열리면 디스코드에 모집 카드가 올라오고, 카드의 ‘참여하기’ 버튼으로 바로 방에 들어갈 수 있어요. 인원이 다 차면 참가자를 부르고, 팀이 확정되면 팀과 대회 코드를, 결과가 나오면 승패와 레이팅 변동을 올려요.</li>
<li><strong>디스코드 명령어</strong>: <strong>/전적 라이엇ID</strong>로 멤버 전적을, <strong>/랭킹</strong>으로 내전레이팅 TOP 10을 볼 수 있어요.</li>
<li><strong>좋아요</strong>: 커뮤니티 글과 댓글·대댓글에 좋아요를 누를 수 있어요. 한 번 더 누르면 취소돼요.</li>
<li><strong>게스트 기록 인정</strong>: 가입 전에 게스트로 참여한 내전도 가입하면 내 전적과 내전레이팅에 반영돼요.</li>
</ul>
<h2>바뀐 점</h2>
<ul>
<li>모집 참가자 카드에 ‘내전 n판’ 대신 협곡 내전 승패를 보여 줘요.</li>
<li>홈 ‘인원 모집’에 참가 신청 중인 내전 방도 함께 보여요.</li>
<li>결과 화면에서 닉네임을 누르면 그 멤버의 전적으로, 나머지를 누르면 자세히 펼쳐져요.</li>
<li>게임 중 화면에서 같은 팀 클랜원을 듀오·3인~5인으로 묶어 보여 주고, 혼자면 ‘솔로’로 표시해요.</li>
<li>로그인 화면 아래 링크 이름을 ‘회원가입’으로 바꿨어요.</li>
</ul>
<h2>고친 점</h2>
<ul>
<li>홈 ‘치른 내전’ 수와 멤버 목록 승패에 칼바람이 섞여 있던 문제를 고쳤어요. 이제 협곡 내전만 세요.</li>
<li>아이템·챔피언 이미지가 늦게 불러와져도 칸 크기가 흐트러지지 않아요.</li>
<li>PC 결과 화면에 표가 두 번 보이던 문제를 고쳤어요.</li>
<li>늦게 가입한 멤버의 레이팅 그래프 순서가 뒤섞이던 문제를 고쳤어요.</li>
</ul>';
UPDATE notices SET body = @body, updated_at = NOW(3) WHERE title = '[패치노트] 12월 29일 업데이트';
INSERT INTO notices (title, body, pinned, views, author_id, created_at, updated_at)
SELECT '[패치노트] 12월 29일 업데이트', @body, 0, 0, (SELECT id FROM users WHERE role = 'ADMIN' ORDER BY id LIMIT 1), NOW(3), NOW(3)
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM notices WHERE title = '[패치노트] 12월 29일 업데이트');
