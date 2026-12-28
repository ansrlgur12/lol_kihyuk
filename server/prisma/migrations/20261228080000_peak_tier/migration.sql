-- 직전 3시즌 최고 티어 (본인 입력)
ALTER TABLE `users`
  ADD COLUMN `peak_tier` ENUM('IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER') NULL,
  ADD COLUMN `peak_rank` ENUM('I', 'II', 'III', 'IV') NULL;
