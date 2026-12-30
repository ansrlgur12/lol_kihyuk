-- 공지와 패치노트 구분 (기존 '[패치노트]' 제목 글은 패치노트로)
ALTER TABLE `notices` ADD COLUMN `category` ENUM('NOTICE', 'PATCH') NOT NULL DEFAULT 'NOTICE';
UPDATE `notices` SET `category` = 'PATCH' WHERE `title` LIKE '[패치노트]%';
CREATE INDEX `notices_category_pinned_created_at_idx` ON `notices`(`category`, `pinned`, `created_at`);
