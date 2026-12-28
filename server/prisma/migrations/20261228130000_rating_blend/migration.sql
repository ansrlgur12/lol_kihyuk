-- 처음 내전레이팅 = 현재 티어 점수 60% + 직전 3시즌 최고 티어 점수 40% (10점 단위 반올림)
-- 현재 티어 점수보다 낮아지지는 않는다. 최고 티어가 없으면 현재 티어 점수 그대로.
-- 아직 내전을 한 판도 하지 않은 회원만 다시 계산한다 (2026-12-28 Moon 결정).
CREATE TABLE `_rating_blend` (
  `user_id` BIGINT NOT NULL PRIMARY KEY,
  `old_mmr` INTEGER NOT NULL,
  `new_mmr` INTEGER NOT NULL,
  `is_active` BOOLEAN NOT NULL
);

INSERT INTO `_rating_blend` (`user_id`, `old_mmr`, `new_mmr`, `is_active`)
SELECT x.id, x.mmr,
  CASE WHEN x.peak_tier IS NULL THEN x.cur
       ELSE GREATEST(x.cur, ROUND((x.cur * 0.6 + x.peak * 0.4) / 10) * 10) END,
  x.status <> 'PENDING'
FROM (
  SELECT u.id, u.mmr, u.status, u.peak_tier,
    (CASE u.solo_tier
      WHEN 'IRON' THEN 200 WHEN 'BRONZE' THEN 600 WHEN 'SILVER' THEN 1000 WHEN 'GOLD' THEN 1400
      WHEN 'PLATINUM' THEN 1800 WHEN 'EMERALD' THEN 2200 WHEN 'DIAMOND' THEN 2600
      WHEN 'MASTER' THEN 3000 + FLOOR(GREATEST(COALESCE(u.solo_lp, 0), 0) / 100) * 100
      WHEN 'GRANDMASTER' THEN 3000 + FLOOR(GREATEST(COALESCE(u.solo_lp, 0), 0) / 100) * 100
      WHEN 'CHALLENGER' THEN 3000 + FLOOR(GREATEST(COALESCE(u.solo_lp, 0), 0) / 100) * 100
      ELSE 1000 END
    + CASE WHEN u.solo_tier IN ('MASTER', 'GRANDMASTER', 'CHALLENGER') OR u.solo_tier IS NULL THEN 0
      ELSE (CASE u.solo_rank WHEN 'III' THEN 100 WHEN 'II' THEN 200 WHEN 'I' THEN 300 ELSE 0 END) END) AS cur,
    (CASE u.peak_tier
      WHEN 'IRON' THEN 200 WHEN 'BRONZE' THEN 600 WHEN 'SILVER' THEN 1000 WHEN 'GOLD' THEN 1400
      WHEN 'PLATINUM' THEN 1800 WHEN 'EMERALD' THEN 2200 WHEN 'DIAMOND' THEN 2600
      WHEN 'MASTER' THEN 3000 + FLOOR(GREATEST(COALESCE(u.peak_lp, 0), 0) / 100) * 100
      WHEN 'GRANDMASTER' THEN 3000 + FLOOR(GREATEST(COALESCE(u.peak_lp, 0), 0) / 100) * 100
      WHEN 'CHALLENGER' THEN 3000 + FLOOR(GREATEST(COALESCE(u.peak_lp, 0), 0) / 100) * 100
      ELSE 1000 END
    + CASE WHEN u.peak_tier IN ('MASTER', 'GRANDMASTER', 'CHALLENGER') OR u.peak_tier IS NULL THEN 0
      ELSE (CASE u.peak_rank WHEN 'III' THEN 100 WHEN 'II' THEN 200 WHEN 'I' THEN 300 ELSE 0 END) END) AS peak
  FROM `users` u
  WHERE u.status IN ('PENDING', 'ACTIVE', 'SUSPENDED') AND u.games = 0
) x;

INSERT INTO `mmr_history` (`user_id`, `type`, `mmr_before`, `mmr_after`, `delta`, `reason`, `created_at`)
SELECT r.user_id, 'MANUAL', r.old_mmr, r.new_mmr, r.new_mmr - r.old_mmr, '초기 점수 기준 변경 (현재 티어 60% + 최고 티어 40%)', NOW(3)
FROM `_rating_blend` r WHERE r.is_active AND r.new_mmr <> r.old_mmr;

UPDATE `users` u JOIN `_rating_blend` r ON r.user_id = u.id SET u.mmr = r.new_mmr WHERE r.new_mmr <> r.old_mmr;

DROP TABLE `_rating_blend`;
