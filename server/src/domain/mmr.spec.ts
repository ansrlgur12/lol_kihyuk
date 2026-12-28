import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialMmrFromTier, mmrDelta } from './mmr';

test('초기 내전MMR: 티어표와 단계 보너스', () => {
  assert.equal(initialMmrFromTier('IRON', 'IV'), 800);
  assert.equal(initialMmrFromTier('BRONZE', 'I'), 975);
  assert.equal(initialMmrFromTier('GOLD', 'II'), 1150);
  assert.equal(initialMmrFromTier('DIAMOND', 'III'), 1425);
  assert.equal(initialMmrFromTier('MASTER', 'I'), 1500);
  assert.equal(initialMmrFromTier('CHALLENGER', 'I'), 1500);
  assert.equal(initialMmrFromTier(null, null), 1000);
});

test('내전MMR 변동: 승 +10, 주 포지션 패 -10, 부·그 밖 패 -5', () => {
  assert.equal(mmrDelta(true, 'MID', 'TOP'), 10);
  assert.equal(mmrDelta(false, 'TOP', 'TOP'), -10);
  assert.equal(mmrDelta(false, 'MID', 'TOP'), -5);
  assert.equal(mmrDelta(false, 'ADC', 'FILL'), -10);
});
