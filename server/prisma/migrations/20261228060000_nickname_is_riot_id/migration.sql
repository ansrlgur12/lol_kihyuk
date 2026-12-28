-- 사이트 이름(nickname)을 라이엇 ID(닉네임#태그)로 통일
UPDATE `users` SET `nickname` = CONCAT(`riot_game_name`, '#', `riot_tag_line`);
