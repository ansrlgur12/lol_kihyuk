-- AlterTable
ALTER TABLE `users` MODIFY `main_position` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL', 'NONE') NOT NULL,
    MODIFY `sub_position` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL', 'NONE') NOT NULL;

-- AlterTable
ALTER TABLE `match_participants` MODIFY `position` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL', 'NONE') NULL,
    MODIFY `main_position_at_lock` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL', 'NONE') NULL,
    MODIFY `sub_position_at_lock` ENUM('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL', 'NONE') NULL;

