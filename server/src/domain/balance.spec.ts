import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposeTeams, positionPenalty, type BalancePlayer } from './balance';
import type { PositionValue } from './positions';

const lanes: PositionValue[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'];
function players(): BalancePlayer[] {
  return Array.from({ length: 10 }, (_, i) => ({
    userId: String(i + 1),
    nickname: `p${i + 1}`,
    mmr: 1000 + i * 50,
    mainPosition: lanes[i % 5],
    subPosition: lanes[(i + 1) % 5],
  }));
}

test('포지션 벌점', () => {
  assert.equal(positionPenalty({ mainPosition: 'TOP', subPosition: 'MID' }, 'TOP'), 0);
  assert.equal(positionPenalty({ mainPosition: 'TOP', subPosition: 'MID' }, 'MID'), 30);
  assert.equal(positionPenalty({ mainPosition: 'TOP', subPosition: 'FILL' }, 'ADC'), 20);
  assert.equal(positionPenalty({ mainPosition: 'TOP', subPosition: 'NONE' }, 'TOP'), 0);
  assert.equal(positionPenalty({ mainPosition: 'TOP', subPosition: 'NONE' }, 'ADC'), 300);
  assert.equal(positionPenalty({ mainPosition: 'FILL', subPosition: 'NONE' }, 'ADC'), 20);
  assert.equal(positionPenalty({ mainPosition: 'TOP', subPosition: 'MID' }, 'ADC'), 100);
});

test('126가지 중 최선 3개, 팀마다 다섯 포지션 한 명씩', () => {
  const res = proposeTeams(players(), 3);
  assert.equal(res.length, 3);
  for (const p of res) {
    assert.equal(p.blue.length, 5);
    assert.equal(p.red.length, 5);
    assert.equal(new Set(p.blue.map((s) => s.position)).size, 5);
    assert.equal(new Set(p.red.map((s) => s.position)).size, 5);
    const ids = new Set([...p.blue, ...p.red].map((s) => s.userId));
    assert.equal(ids.size, 10);
  }
  assert.ok(res[0].score <= res[1].score && res[1].score <= res[2].score);
  // 모두 주 포지션에 서는 조합은 MMR 차이가 250이라, 최선 점수는 250 이하여야 한다
  assert.ok(res[0].score <= 250);
  for (const p of res) assert.equal(p.score, p.mmrDiff + p.bluePenalty + p.redPenalty);
});
