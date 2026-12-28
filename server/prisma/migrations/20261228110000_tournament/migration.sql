-- 토너먼트: 종류, 라운드, 경기별 블루·레드 팀 번호
ALTER TABLE `matches`
  ADD COLUMN `kind` VARCHAR(12) NOT NULL DEFAULT 'SCRIM',
  ADD COLUMN `round` INTEGER NULL,
  ADD COLUMN `blue_team_no` INTEGER NULL,
  ADD COLUMN `red_team_no` INTEGER NULL;

-- 이미 있는 20·30명 방 경기는 1·2팀, 3·4팀, 5·6팀 순서로 짝지어져 있었다
UPDATE `matches` SET `blue_team_no` = `game_no` * 2 - 1, `red_team_no` = `game_no` * 2 WHERE `parent_id` IS NOT NULL AND `game_no` IS NOT NULL;

CREATE INDEX `matches_kind_idx` ON `matches`(`kind`);
