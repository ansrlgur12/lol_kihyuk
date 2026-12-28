-- CreateTable
CREATE TABLE `guest_plays` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `match_id` BIGINT NOT NULL,
    `puuid` VARCHAR(100) NULL,
    `game_name` VARCHAR(64) NULL,
    `tag_line` VARCHAR(16) NULL,
    `riot_key` VARCHAR(100) NOT NULL,
    `team` ENUM('BLUE', 'RED') NOT NULL,
    `win` BOOLEAN NOT NULL,
    `champion_key` VARCHAR(40) NULL,
    `riot_position` VARCHAR(20) NULL,
    `kills` INTEGER NULL,
    `deaths` INTEGER NULL,
    `assists` INTEGER NULL,
    `claimed_by` BIGINT NULL,
    `claimed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `guest_plays_match_id_idx`(`match_id`),
    INDEX `guest_plays_puuid_idx`(`puuid`),
    INDEX `guest_plays_riot_key_idx`(`riot_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `guest_plays` ADD CONSTRAINT `guest_plays_match_id_fkey` FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `guest_plays` ADD CONSTRAINT `guest_plays_claimed_by_fkey` FOREIGN KEY (`claimed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

