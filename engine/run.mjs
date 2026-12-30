import { createMatch, step, act, roll } from './engine.mjs';
import { decide } from './bots.mjs';
// Both players decide from the same state, before any action is applied.
// A player is a bot name or a function (match, team) => actions.
// noise = percent of decisions that a player misses, as a person would.
export function play(a, b, seed, rules, each, noise = 0) {
  const m = createMatch(seed, rules), luck = { rng: seed * 7919 | 0 }, f = p => typeof p === 'string' ? (m, t) => decide(p, m, t) : p, A = f(a), B = f(b);
  while (m.winner < 0) {
    if (m.tick % 5 === 0) {
      const x = noise && roll(luck, 100) < noise ? [] : A(m, 0), y = noise && roll(luck, 100) < noise ? [] : B(m, 1);
      x.forEach(q => act(m, 0, q)); y.forEach(q => act(m, 1, q));
    }
    step(m); each?.(m);
  }
  return m;
}
