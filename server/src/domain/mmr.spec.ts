import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialMmrFromTier, mmrDelta } from './mmr';

test('초기 내전MMR: 티어표와 단계 보너스', () => {
  assert.equal(initialMmrFromTier('SILVER', 'IV'), 1000);
  assert.equal(initialMmrFromTier('SILVER', 'III'), 1100);
  assert.equal(initialMmrFromTier('SILVER', 'II'), 1200);
  assert.equal(initialMmrFromTier('GOLD', 'IV'), 1400);
  assert.equal(initialMmrFromTier('IRON', 'IV'), 200);
  assert.equal(initialMmrFromTier('DIAMOND', 'I'), 2900);
  assert.equal(initialMmrFromTier('MASTER', null, 0), 3000);
  assert.equal(initialMmrFromTier('GRANDMASTER', null, 450), 3400);
  assert.equal(initialMmrFromTier(null, null), 1000);
});

test('내전MMR 변동: 승 +10, 주 포지션 패 -10, 부·그 밖 패 -5', () => {
  assert.equal(mmrDelta(true, 'MID', 'TOP'), 10);
  assert.equal(mmrDelta(false, 'TOP', 'TOP'), -10);
  assert.equal(mmrDelta(false, 'MID', 'TOP'), -5);
  assert.equal(mmrDelta(false, 'ADC', 'FILL'), -10);
});
