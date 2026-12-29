-- 공지사항에 12월 29일 패치노트를 올린다 (이미 올렸으면 내용만 새로 바꾼다)
-- 사용법 (server 폴더): bash prisma/fixes/apply.sh prisma/fixes/notice-2026-12-29.sql
SET NAMES utf8mb4;

SET @body = '<h2>새 기능</h2>
<ul>
<li><strong>전적 탭</strong>: 끝난 내전 최신순 목록 추가. 전체·협곡·칼바람 필터.</li>
<li><strong>패치노트</strong>: 홈 ‘현재 패치’ 아래 ‘패치노트 보러가기’ 추가. 라이엇 공식 패치노트의 챔피언 변경을 상향·하향·조정으로 나눠 챔피언·스킬 아이콘과 함께 표시. 3시간마다 자동 최신화.</li>
<li><strong>챔피언 통계</strong>: 메뉴에 ‘챔피언’ 추가. 협곡 내전 기준 챔피언별 판수·승률·KDA·픽률 표시. 전체·탑·정글·미드·원딜·서폿 탭, 판수·승률·KDA 정렬. 챔피언을 누르면 누가 언제 했는지 승패·KDA 목록 표시.</li>
<li><strong>새 모집 알림</strong>: 화면 위 오른쪽 종 버튼으로 켜기. 내전·자유랭크·칼바람 상관없이 새 모집 방이 열리면 폰·PC로 알림. 아이폰은 사파리 공유 → ‘홈 화면에 추가’ 후 그 아이콘으로 열어야 종 버튼 표시.</li>
<li><strong>관리자 신청 알림</strong>: 가입 신청·라이엇 ID 변경 신청·최고 티어 변경 신청이 들어오면 관리자에게만 푸시 알림. 누르면 해당 승인 화면으로 이동.</li>
<li><strong>디스코드 연동</strong>: 모집 방이 열리면 디스코드에 모집 카드 게시, ‘참여하기’ 버튼으로 바로 방 이동. 인원 마감 시 참가자 호출, 팀 확정 시 팀·대회 코드, 결과 반영 시 승패·레이팅 변동 게시.</li>
<li><strong>디스코드 명령어</strong>: <strong>/전적 라이엇ID</strong>로 멤버 전적, <strong>/랭킹</strong>으로 내전레이팅 TOP 10 조회.</li>
<li><strong>좋아요</strong>: 커뮤니티 글·댓글·대댓글 좋아요 추가. 한 번 더 누르면 취소.</li>
<li><strong>게스트 기록 인정</strong>: 가입 전 게스트로 참여한 내전을 가입 후 내 전적·내전레이팅에 반영.</li>
</ul>
<h2>변경</h2>
<ul>
<li>언랭 처음 내전레이팅 1000점 → 500점으로 변경. 언랭으로 시작한 멤버는 처음 점수부터 500점 기준으로 다시 계산, 이후 내전 승패는 그대로 반영.</li>
<li>모집 참가자 카드: ‘내전 n판’ 대신 협곡 내전 승패 표시.</li>
<li>홈 ‘인원 모집’: 참가 신청 중인 내전 방도 표시.</li>
<li>결과 화면: 닉네임 누르면 멤버 전적, 나머지 누르면 펼치기.</li>
<li>게임 중 화면: 같은 팀 클랜원 듀오·3인~5인 묶음, 혼자면 ‘솔로’ 표시.</li>
<li>로그인 화면 링크 이름 ‘회원가입’으로 변경.</li>
</ul>
<h2>수정</h2>
<ul>
<li>홈 ‘치른 내전’ 수·멤버 목록 승패에 칼바람이 섞이던 문제 수정. 협곡 내전만 집계.</li>
<li>아이템·챔피언 이미지가 늦게 불러와질 때 칸 크기가 흐트러지던 문제 수정.</li>
<li>PC 결과 화면에 표가 두 번 보이던 문제 수정.</li>
<li>늦게 가입한 멤버의 레이팅 그래프 순서가 뒤섞이던 문제 수정.</li>
</ul>';
UPDATE notices SET body = @body, updated_at = NOW(3) WHERE title = '[패치노트] 12월 29일 업데이트';
INSERT INTO notices (title, body, pinned, views, author_id, created_at, updated_at)
SELECT '[패치노트] 12월 29일 업데이트', @body, 0, 0, (SELECT id FROM users WHERE role = 'ADMIN' ORDER BY id LIMIT 1), NOW(3), NOW(3)
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM notices WHERE title = '[패치노트] 12월 29일 업데이트');
