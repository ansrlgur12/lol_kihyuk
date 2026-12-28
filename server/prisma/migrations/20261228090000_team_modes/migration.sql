-- 팀 구성 방식(자동·릴레이 뽑기), 방 인원 10·20·30명, 경기별 하위 내전
ALTER TABLE `matches` MODIFY `status` ENUM('OPEN', 'DRAFTING', 'LOCKED', 'COMPLETED', 'CANCELED') NOT NULL DEFAULT 'OPEN',
    ADD COLUMN `capacity` INTEGER NOT NULL DEFAULT 10,
    ADD COLUMN `team_mode` VARCHAR(10) NOT NULL DEFAULT 'AUTO',
    ADD COLUMN `parent_id` BIGINT NULL,
    ADD COLUMN `game_no` INTEGER NULL;

ALTER TABLE `match_participants` ADD COLUMN `team_no` INTEGER NULL,
    ADD COLUMN `is_captain` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `pick_no` INTEGER NULL,
    ADD COLUMN `picked_by` BIGINT NULL;

CREATE INDEX `matches_parent_id_idx` ON `matches`(`parent_id`);

ALTER TABLE `matches` ADD CONSTRAINT `matches_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `matches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
