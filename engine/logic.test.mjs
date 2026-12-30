import test from 'node:test'; import assert from 'node:assert/strict';
import { createMatch, step } from './engine.mjs'; import { run, player, size, LESSONS } from './logic.mjs'; import { play } from './run.mjs';
test('size counts each rule and each condition', () => assert.deepEqual(Object.values(LESSONS).map(size), [4, 8, 19]));
test('a function runs one time for each lane', () => {
  const m = createMatch(1); for (let i = 0; i < 900; i++) step(m);
  assert.deepEqual(run(LESSONS.first, m, 0).filter(a => a.t === 'release').map(a => a.lane), [0, 1, 2]);
});
test('a program that calls itself stops', () => { const m = createMatch(1); assert.ok(run({ main: [{ if: [], do: ['each', 'A'] }], fn: { A: [{ if: [], do: ['each', 'A'] }, { if: [], do: ['fire', 'L'] }] } }, m, 0).length < 300); });
test('a program does not change the match, and the result repeats', () => {
  const m = createMatch(2); for (let i = 0; i < 300; i++) step(m); const a = JSON.stringify(m); run(LESSONS.planner, m, 1); assert.equal(JSON.stringify(m), a);
  const f = () => JSON.stringify(play(player(LESSONS.planner), 'counter', 5)); assert.equal(f(), f());
});
