-- 리플레이로 결과를 넣은 경기(완료)의 시간을 지금 시각 하나로 맞춘다.
-- 대상: matches.replay_hash가 있는 완료 경기와 그 방(여러 경기 방의 상위 방),
--       그 경기의 참가 기록(match_participants.joined_at), 레이팅 기록(mmr_history.created_at)
-- 같은 시각이 되면 순서는 등록 순서(id)대로 정렬된다.
SET @now = UTC_TIMESTAMP(3);

CREATE TEMPORARY TABLE fix_ids (id BIGINT PRIMARY KEY);
INSERT INTO fix_ids SELECT id FROM matches WHERE replay_hash IS NOT NULL AND status = 'COMPLETED';
INSERT IGNORE INTO fix_ids SELECT m.parent_id FROM matches m JOIN fix_ids f ON f.id = m.id WHERE m.parent_id IS NOT NULL;

SELECT COUNT(*) AS '바꿀 경기 수' FROM fix_ids;

UPDATE mmr_history h JOIN fix_ids f ON f.id = h.match_id SET h.created_at = @now WHERE h.type = 'MATCH';
UPDATE match_participants p JOIN fix_ids f ON f.id = p.match_id SET p.joined_at = @now;
UPDATE matches m JOIN fix_ids f ON f.id = m.id
  SET m.scheduled_at = @now,
      m.completed_at = IF(m.completed_at IS NULL, NULL, @now),
      m.locked_at = IF(m.locked_at IS NULL, NULL, @now);

DROP TEMPORARY TABLE fix_ids;
