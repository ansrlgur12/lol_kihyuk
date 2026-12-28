-- CreateTable
CREATE TABLE `users` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `login_id` VARCHAR(32) NOT NULL,
    `password_hash` VARCHAR(100) NOT NULL,
    `nickname` VARCHAR(32) NOT NULL,
    `riot_game_name` VARCHAR(32) NOT NULL,
    `riot_tag_line` VARCHAR(8) NOT NULL,
    `riot_puuid` VARCHAR(100) NULL,
    `main_position` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL') NOT NULL,
    `sub_position` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL') NOT NULL,
    `solo_tier` ENUM('IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER') NULL,
    `solo_rank` ENUM('I', 'II', 'III', 'IV') NULL,
    `solo_lp` INTEGER NULL,
    `tier_status` ENUM('RANKED', 'UNRANKED', 'FAILED') NOT NULL DEFAULT 'FAILED',
    `tier_checked_at` DATETIME(3) NULL,
    `status` ENUM('PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED', 'LEFT') NOT NULL DEFAULT 'PENDING',
    `role` ENUM('MEMBER', 'ADMIN') NOT NULL DEFAULT 'MEMBER',
    `mmr` INTEGER NOT NULL DEFAULT 1000,
    `games` INTEGER NOT NULL DEFAULT 0,
    `wins` INTEGER NOT NULL DEFAULT 0,
    `losses` INTEGER NOT NULL DEFAULT 0,
    `approved_by` BIGINT NULL,
    `approved_at` DATETIME(3) NULL,
    `reject_reason` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_login_id_key`(`login_id`),
    UNIQUE INDEX `users_nickname_key`(`nickname`),
    UNIQUE INDEX `users_riot_puuid_key`(`riot_puuid`),
    INDEX `users_status_mmr_idx`(`status`, `mmr`),
    UNIQUE INDEX `users_riot_game_name_riot_tag_line_key`(`riot_game_name`, `riot_tag_line`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matches` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(100) NOT NULL,
    `scheduled_at` DATETIME(3) NOT NULL,
    `status` ENUM('OPEN', 'LOCKED', 'COMPLETED', 'CANCELED') NOT NULL DEFAULT 'OPEN',
    `winner_team` ENUM('BLUE', 'RED') NULL,
    `blue_mmr_sum` INTEGER NULL,
    `red_mmr_sum` INTEGER NULL,
    `created_by` BIGINT NOT NULL,
    `pick_type` VARCHAR(20) NOT NULL DEFAULT 'TOURNAMENT_DRAFT',
    `tournament_id` INTEGER NULL,
    `tournament_code` VARCHAR(100) NULL,
    `result_ready_at` DATETIME(3) NULL,
    `riot_match_id` VARCHAR(40) NULL,
    `locked_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `memo` TEXT NULL,
    `season_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `matches_status_scheduled_at_idx`(`status`, `scheduled_at`),
    INDEX `matches_tournament_code_idx`(`tournament_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `match_participants` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `match_id` BIGINT NOT NULL,
    `user_id` BIGINT NOT NULL,
    `entry_status` ENUM('JOINED', 'WAITING', 'CANCELED') NOT NULL DEFAULT 'JOINED',
    `joined_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `team` ENUM('BLUE', 'RED') NULL,
    `position` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL') NULL,
    `main_position_at_lock` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL') NULL,
    `sub_position_at_lock` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL') NULL,
    `mmr_before` INTEGER NULL,
    `mmr_delta` INTEGER NULL,
    `result` ENUM('WIN', 'LOSS') NULL,
    `champion_key` VARCHAR(40) NULL,
    `riot_position` VARCHAR(20) NULL,
    `kills` INTEGER NULL,
    `deaths` INTEGER NULL,
    `assists` INTEGER NULL,

    INDEX `match_participants_user_id_match_id_idx`(`user_id`, `match_id`),
    UNIQUE INDEX `match_participants_match_id_user_id_key`(`match_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mmr_history` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT NOT NULL,
    `match_id` BIGINT NULL,
    `type` ENUM('INITIAL', 'MATCH', 'MANUAL', 'REVERT', 'SEASON_RESET') NOT NULL,
    `mmr_before` INTEGER NOT NULL,
    `mmr_after` INTEGER NOT NULL,
    `delta` INTEGER NOT NULL,
    `reason` TEXT NULL,
    `created_by` BIGINT NULL,
    `season_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `mmr_history_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `nickname_requests` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT NOT NULL,
    `old_nickname` VARCHAR(32) NOT NULL,
    `new_nickname` VARCHAR(32) NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `reviewed_by` BIGINT NULL,
    `reviewed_at` DATETIME(3) NULL,
    `reject_reason` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `nickname_requests_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `sid` VARCHAR(128) NOT NULL,
    `data` TEXT NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,

    INDEX `sessions_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`sid`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `riot_cache` (
    `cache_key` VARCHAR(255) NOT NULL,
    `payload` LONGTEXT NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `riot_cache_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`cache_key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `app_settings` (
    `key` VARCHAR(100) NOT NULL,
    `value` TEXT NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_approved_by_fkey` FOREIGN KEY (`approved_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matches` ADD CONSTRAINT `matches_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_participants` ADD CONSTRAINT `match_participants_match_id_fkey` FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_participants` ADD CONSTRAINT `match_participants_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mmr_history` ADD CONSTRAINT `mmr_history_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mmr_history` ADD CONSTRAINT `mmr_history_match_id_fkey` FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mmr_history` ADD CONSTRAINT `mmr_history_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `nickname_requests` ADD CONSTRAINT `nickname_requests_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `nickname_requests` ADD CONSTRAINT `nickname_requests_reviewed_by_fkey` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
