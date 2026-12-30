-- 공지를 디스코드 공지 채널에 올린 메시지 ID
ALTER TABLE `notices` ADD COLUMN `discord_message_id` VARCHAR(32) NULL;
