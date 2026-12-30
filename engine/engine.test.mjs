import test from 'node:test'; import assert from 'node:assert/strict';
import { createMatch, step, act, packets, addPipe, STRIKE, GUARD, SURGE } from './engine.mjs';
import { BOTS } from './bots.mjs'; import { play } from './run.mjs';
const names = Object.keys(BOTS);

test('liquid is never created or lost, and no value is negative', () => {
  for (const [i, a] of names.entries()) play(a, names[(i + 3) % names.length], i + 1, {}, m => {
    if (m.tick % 7) return;
    for (const s of m.teams) {
      assert.equal(s.net.made, packets(s.net) + s.net.launched + s.net.vented);
      assert.ok([...s.towers, s.heart, s.parts].every(v => Number.isInteger(v) && v >= 0));
      for (const g of s.gates) assert.ok(s.net.nodes[g].store.reduce((x, y) => x + y) <= m.rules.storeCap);
    }
  });
});
test('the same seed gives the same match', () => assert.equal(JSON.stringify(play('counter', 'greedy', 9)), JSON.stringify(play('counter', 'greedy', 9))));
test('a saved match continues in the same way', () => {
  const a = createMatch(4); for (let i = 0; i < 500; i++) step(a); act(a, 0, { t: 'release', lane: 1 });
  const b = JSON.parse(JSON.stringify(a)); for (let i = 0; i < 500; i++) { step(a); step(b); } assert.deepEqual(a, b);
});
test('sides are fair: swapped players give the mirrored result', () => {
  for (const [a, b] of [['strike', 'counter'], ['greedy', 'spread'], ['waiter', 'surge']]) for (let s = 1; s < 6; s++) {
    // Rewards use one random stream, so compare without rewards.
    const none = m => m.teams.forEach(t => t.offers.length = 0), x = play(a, b, s, {}, none), y = play(b, a, s, {}, none);
    assert.equal(x.tick, y.tick); assert.equal(x.winner, y.winner === 2 ? 2 : 1 - y.winner);
  }
});
test('each wave type beats one type and loses to one', () => {
  const duel = (p, q) => { const m = createMatch(1); m.waves.push({ team: 0, lane: 0, pos: 0, p }, { team: 1, lane: 0, pos: 0, p: q }); while (m.waves.length === 2) step(m); return m.waves[0]?.team ?? 2; };
  const S = [30, 0, 0], G = [0, 30, 0], U = [0, 0, 30];
  assert.deepEqual([duel(S, U), duel(U, G), duel(G, S), duel(S, G), duel(S, S)], [0, 0, 0, 1, 2]);
  assert.equal(duel([60, 0, 0], G), 0); // a much larger wave still wins against its counter
});
test('a change of recipe takes time, because old liquid must leave the pipes', () => {
  const m = createMatch(2), s = m.teams[0]; act(m, 0, { t: 'valve', node: s.mix, w: [1, 0, 0] }); act(m, 0, { t: 'valve', node: s.route, w: [1, 0, 0] });
  for (let i = 0; i < 200; i++) step(m); act(m, 0, { t: 'valve', node: s.mix, w: [0, 1, 0] });
  const g = s.net.nodes[s.gates[0]]; let n = 0; while (!g.store[1] && n < 1000) { step(m); n++; }
  assert.ok(n > 20 && n < 300, `${n} ticks`);
});
test('illegal actions change nothing', () => {
  const m = createMatch(3), before = JSON.stringify(m);
  for (const a of [{ t: 'release', lane: 0 }, { t: 'release', lane: 9 }, { t: 'pick', i: 0 }, { t: 'repair', lane: 0 }, { t: 'build', type: 'source', to: 0, len: 5 }, { t: 'build', type: 'x', to: 0, len: 5 }, { t: 'valve', node: 0, w: [-1, 1, 1] }, { t: 'valve', node: 99, w: [] }, { t: 'x' }]) assert.equal(act(m, 0, a), false);
  assert.equal(addPipe(m.teams[0].net, 2, 1, 4), -1); assert.equal(JSON.stringify(m), before);
});
