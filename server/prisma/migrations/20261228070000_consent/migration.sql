-- 이용약관·개인정보처리방침·전적 공개 동의 기록
ALTER TABLE `users`
  ADD COLUMN `terms_agreed_at` DATETIME(3) NULL,
  ADD COLUMN `privacy_agreed_at` DATETIME(3) NULL,
  ADD COLUMN `records_consent_at` DATETIME(3) NULL,
  ADD COLUMN `consent_version` VARCHAR(20) NULL;
