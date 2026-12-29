-- AlterTable
ALTER TABLE `comment_likes` ADD COLUMN `value` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `post_likes` ADD COLUMN `value` INTEGER NOT NULL DEFAULT 1;

