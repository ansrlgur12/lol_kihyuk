-- 운영 봇 계정 표시
ALTER TABLE `users` ADD COLUMN `is_bot` BOOLEAN NOT NULL DEFAULT false;
