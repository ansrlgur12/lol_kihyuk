-- 레이팅 추이에서 사이트 준비 중에 생긴 기록을 지운다.
--   '첫 관리자 (승인 화면에서 티어를 다시 조회해 점수를 조정하세요)'
--   '초기 점수 기준 변경 (실버 IV 1000점, 단계마다 100점)'
--   '초기 점수 기준 변경 (현재 티어 60% + 최고 티어 40%)'
-- 지우기 전에, 그 회원의 처음 점수 기록(INITIAL)을 바뀐 뒤 점수로 맞춰서 그래프가 갑자기 뛰지 않게 한다.
-- 회원의 현재 레이팅(users.mmr)은 바꾸지 않는다.

CREATE TEMPORARY TABLE fix_last (user_id BIGINT PRIMARY KEY, mmr INT);
INSERT INTO fix_last (user_id, mmr)
SELECT h.user_id, h.mmr_after
FROM mmr_history h
JOIN (
  SELECT user_id, MAX(id) AS id FROM mmr_history
  WHERE reason LIKE '초기 점수 기준 변경%'
  GROUP BY user_id
) last ON last.id = h.id;

UPDATE mmr_history h JOIN fix_last f ON f.user_id = h.user_id
  SET h.mmr_before = f.mmr, h.mmr_after = f.mmr, h.delta = 0
  WHERE h.type = 'INITIAL' AND (h.reason IS NULL OR h.reason NOT LIKE '첫 관리자%');

SELECT COUNT(*) AS '지울 기록 수' FROM mmr_history
  WHERE reason LIKE '초기 점수 기준 변경%' OR reason LIKE '첫 관리자 (승인 화면에서 티어를 다시 조회해 점수를 조정하세요)%';

DELETE FROM mmr_history
  WHERE reason LIKE '초기 점수 기준 변경%' OR reason LIKE '첫 관리자 (승인 화면에서 티어를 다시 조회해 점수를 조정하세요)%';

DROP TEMPORARY TABLE fix_last;
