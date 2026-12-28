import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { draftOrder, draftTurn, proposeMultiTeams, type TeamPlayer } from './teams';

const POS = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const;
function players(n: number): TeamPlayer[] {
  return [...Array(n)].map((_, i) => ({
    userId: String(i + 1),
    nickname: `p${i + 1}`,
    mmr: 900 + ((i * 37) % 500),
    tierScore: 900 + ((i * 53) % 500),
    mainPosition: POS[i % 5],
    subPosition: POS[(i + 2) % 5],
  }));
}

test('릴레이 순서: 1→n, n→1 번갈아', () => {
  assert.deepEqual(
    draftOrder(4).map((x) => x.teamNo),
    [1, 2, 3, 4, 4, 3, 2, 1, 1, 2, 3, 4, 4, 3, 2, 1],
  );
  assert.equal(draftTurn(2, 8), null);
  assert.deepEqual(draftTurn(2, 2), { round: 2, teamNo: 2 });
});

test('10명 자동 배정: 2팀, 포지션 다 채움', () => {
  const [best] = proposeMultiTeams(players(10), 2);
  assert.equal(best.teams.length, 2);
  assert.equal(best.games.length, 1);
  for (const t of best.teams) assert.equal(new Set(t.slots.map((s) => s.position)).size, 5);
});

test('20·30명 자동 배정: 모든 사람이 한 번씩, 경기별 차이 작게', () => {
  for (const n of [20, 30]) {
    const list = proposeMultiTeams(players(n), n / 5);
    const best = list[0];
    const ids = best.teams.flatMap((t) => t.slots.map((s) => s.userId));
    assert.equal(new Set(ids).size, n);
    assert.equal(best.games.length, n / 10);
    // 포지션이 고르게 섞인 시험 데이터라 벌점 없이 맞출 수 있어야 한다
    assert.equal(best.teams.reduce((s, t) => s + t.penalty, 0), 0);
    assert.ok(best.score <= 200, `점수 ${best.score}`);
    for (const t of best.teams) assert.equal(new Set(t.slots.map((s) => s.position)).size, 5);
  }
});
