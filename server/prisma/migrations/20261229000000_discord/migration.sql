-- 디스코드 모집 카드(메시지 id)와 인원 마감 호출 시각
ALTER TABLE `matches` ADD COLUMN `discord_message_id` VARCHAR(32) NULL, ADD COLUMN `discord_full_at` DATETIME(3) NULL;
