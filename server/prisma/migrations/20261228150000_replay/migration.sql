-- 리플레이 파일로 결과 반영
ALTER TABLE `matches`
  ADD COLUMN `replay_stats` LONGTEXT NULL,
  ADD COLUMN `replay_hash` VARCHAR(64) NULL,
  ADD COLUMN `replay_uploaded_at` DATETIME(3) NULL;

CREATE INDEX `matches_replay_hash_idx` ON `matches`(`replay_hash`);
