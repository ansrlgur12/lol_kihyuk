-- 최고 티어 LP(마스터 이상), 프로필 아이콘
ALTER TABLE `users` ADD COLUMN `peak_lp` INTEGER NULL,
    ADD COLUMN `profile_icon_id` INTEGER NULL;

-- 초기 내전레이팅 기준 변경 (2026-12-28): 실버 IV 1000, 단계마다 100, 마스터 이상 3000 + LP 100당 100
-- 이미 등록된 회원은 (지금 점수 - 처음 받은 점수) 변동분은 그대로 두고 처음 점수만 새 기준으로 바꾼다.
-- 처음 점수를 최고 티어 기준으로 받은 회원(관리자가 고른 경우)은 최고 티어의 새 점수로 바꾼다.
CREATE TABLE `_rating_rescale` (
  `user_id` BIGINT NOT NULL PRIMARY KEY,
  `old_mmr` INTEGER NOT NULL,
  `new_mmr` INTEGER NOT NULL,
  `is_active` BOOLEAN NOT NULL
);

INSERT INTO `_rating_rescale` (`user_id`, `old_mmr`, `new_mmr`, `is_active`)
SELECT x.id, x.mmr,
  x.mmr - x.first_mmr + CASE
    WHEN x.peak_tier IS NOT NULL AND x.first_mmr = x.old_peak AND x.first_mmr <> x.old_cur THEN x.new_peak
    ELSE x.new_cur END,
  x.status <> 'PENDING'
FROM (
  SELECT u.id, u.mmr, u.status, u.peak_tier,
    COALESCE(h.mmr_after, u.mmr) AS first_mmr,
    (CASE u.solo_tier
      WHEN 'IRON' THEN 800 WHEN 'BRONZE' THEN 900 WHEN 'SILVER' THEN 1000 WHEN 'GOLD' THEN 1100
      WHEN 'PLATINUM' THEN 1200 WHEN 'EMERALD' THEN 1300 WHEN 'DIAMOND' THEN 1400
      WHEN 'MASTER' THEN 1500 WHEN 'GRANDMASTER' THEN 1500 WHEN 'CHALLENGER' THEN 1500 ELSE 1000 END
    + CASE WHEN u.solo_tier IN ('MASTER', 'GRANDMASTER', 'CHALLENGER') OR u.solo_tier IS NULL THEN 0
      ELSE (CASE u.solo_rank WHEN 'III' THEN 25 WHEN 'II' THEN 50 WHEN 'I' THEN 75 ELSE 0 END) END) AS old_cur,
    (CASE u.peak_tier
      WHEN 'IRON' THEN 800 WHEN 'BRONZE' THEN 900 WHEN 'SILVER' THEN 1000 WHEN 'GOLD' THEN 1100
      WHEN 'PLATINUM' THEN 1200 WHEN 'EMERALD' THEN 1300 WHEN 'DIAMOND' THEN 1400
      WHEN 'MASTER' THEN 1500 WHEN 'GRANDMASTER' THEN 1500 WHEN 'CHALLENGER' THEN 1500 ELSE 1000 END
    + CASE WHEN u.peak_tier IN ('MASTER', 'GRANDMASTER', 'CHALLENGER') OR u.peak_tier IS NULL THEN 0
      ELSE (CASE u.peak_rank WHEN 'III' THEN 25 WHEN 'II' THEN 50 WHEN 'I' THEN 75 ELSE 0 END) END) AS old_peak,
    (CASE u.solo_tier
      WHEN 'IRON' THEN 200 WHEN 'BRONZE' THEN 600 WHEN 'SILVER' THEN 1000 WHEN 'GOLD' THEN 1400
      WHEN 'PLATINUM' THEN 1800 WHEN 'EMERALD' THEN 2200 WHEN 'DIAMOND' THEN 2600
      WHEN 'MASTER' THEN 3000 + FLOOR(GREATEST(COALESCE(u.solo_lp, 0), 0) / 100) * 100
      WHEN 'GRANDMASTER' THEN 3000 + FLOOR(GREATEST(COALESCE(u.solo_lp, 0), 0) / 100) * 100
      WHEN 'CHALLENGER' THEN 3000 + FLOOR(GREATEST(COALESCE(u.solo_lp, 0), 0) / 100) * 100
      ELSE 1000 END
    + CASE WHEN u.solo_tier IN ('MASTER', 'GRANDMASTER', 'CHALLENGER') OR u.solo_tier IS NULL THEN 0
      ELSE (CASE u.solo_rank WHEN 'III' THEN 100 WHEN 'II' THEN 200 WHEN 'I' THEN 300 ELSE 0 END) END) AS new_cur,
    (CASE u.peak_tier
      WHEN 'IRON' THEN 200 WHEN 'BRONZE' THEN 600 WHEN 'SILVER' THEN 1000 WHEN 'GOLD' THEN 1400
      WHEN 'PLATINUM' THEN 1800 WHEN 'EMERALD' THEN 2200 WHEN 'DIAMOND' THEN 2600
      WHEN 'MASTER' THEN 3000 + FLOOR(GREATEST(COALESCE(NULL, 0), 0) / 100) * 100
      WHEN 'GRANDMASTER' THEN 3000 + FLOOR(GREATEST(COALESCE(NULL, 0), 0) / 100) * 100
      WHEN 'CHALLENGER' THEN 3000 + FLOOR(GREATEST(COALESCE(NULL, 0), 0) / 100) * 100
      ELSE 1000 END
    + CASE WHEN u.peak_tier IN ('MASTER', 'GRANDMASTER', 'CHALLENGER') OR u.peak_tier IS NULL THEN 0
      ELSE (CASE u.peak_rank WHEN 'III' THEN 100 WHEN 'II' THEN 200 WHEN 'I' THEN 300 ELSE 0 END) END) AS new_peak
  FROM `users` u
  LEFT JOIN (SELECT user_id, MIN(id) AS id FROM `mmr_history` WHERE `type` = 'INITIAL' GROUP BY user_id) f ON f.user_id = u.id
  LEFT JOIN `mmr_history` h ON h.id = f.id
  WHERE u.status IN ('PENDING', 'ACTIVE', 'SUSPENDED')
) x;

INSERT INTO `mmr_history` (`user_id`, `type`, `mmr_before`, `mmr_after`, `delta`, `reason`, `created_at`)
SELECT r.user_id, 'MANUAL', r.old_mmr, r.new_mmr, r.new_mmr - r.old_mmr, '초기 점수 기준 변경 (실버 IV 1000점, 단계마다 100점)', NOW(3)
FROM `_rating_rescale` r WHERE r.is_active AND r.new_mmr <> r.old_mmr;

UPDATE `users` u JOIN `_rating_rescale` r ON r.user_id = u.id SET u.mmr = r.new_mmr;

DROP TABLE `_rating_rescale`;
