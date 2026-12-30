// Random search for better numbers. Usage: node tune.mjs <seconds>
import { fork } from 'node:child_process'; import os from 'node:os';
import { RULES, TPS } from './engine.mjs'; import { play } from './run.mjs';
const SET = ['strike', 'spread', 'balanced', 'counter', 'waiter', 'greedy'];
export function measure(rules, N = 4) {
  const w = {}, T = []; let draws = 0, g = 0; for (const n of SET) w[n] = 0;
  SET.forEach((a, i) => SET.slice(i + 1).forEach(b => { for (let s = 1; s <= N; s++) { const f = s % 2, m = f ? play(b, a, s, rules) : play(a, b, s, rules); g++; T.push(m.tick / TPS); if (m.winner === 2) { draws++; w[a] += .5; w[b] += .5; } else w[(m.winner === 0) === !f ? a : b]++; } }));
  for (const n of SET) w[n] = Math.round(w[n] / (N * (SET.length - 1)) * 100);
  let first = 0, won = 0; // equal skill: the same strategy on both sides, with human-like misses
  for (const n of ['balanced', 'counter', 'greedy', 'spread']) for (let s = 1; s <= N * 3; s++) { const m = play(n, n, s, rules, null, 60); if (m.log[0] && m.winner < 2) { first++; if (m.log[0].lost !== m.winner) won++; } }
  T.sort((a, b) => a - b); return { win: w, best: Math.max(...Object.values(w)), len: Math.round(T[T.length >> 1]), draws: Math.round(draws / g * 100), snow: Math.round(won / first * 100) };
}
const over = (v, a) => Math.max(0, v - a);
const score = r => over(r.best, 65) * 2 + over(r.snow, 68) + over(r.draws, 3) * 2 + over(r.len, 420) / 5 + over(240, r.len) / 5;
const pick = a => a[Math.floor(Math.random() * a.length)];
const sample = () => ({ towerHp: pick([90, 120, 150]), heartHp: pick([150, 200, 300, 400]), towerArmor: pick([3, 6, 10]), edge: pick([130, 150, 180, 220]), sourceStep: pick([0, 40, 80]), relief: pick([0, 10, 20, 30]), maxSources: pick([3, 4]), parts: pick([60, 100]), cost: { ...RULES.cost, source: pick([60, 100, 140]), repair: pick([25, 40]) }, hit: pick([[100, 40, 60], [100, 60, 80], [120, 50, 60]]), overtime: pick([180, 240, 300]) * TPS, freeze: pick([1, 2]) });
if (process.send) { process.on('message', end => { while (Date.now() < end) { const rules = sample(), r = measure(rules); process.send({ s: score(r), r, rules }); } process.disconnect(); }); }
else if (process.argv[1].endsWith('tune.mjs')) {
  const all = [], end = Date.now() + 1000 * (process.argv[2] || 45); console.log('now', JSON.stringify(measure({})));
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, () => new Promise(ok => { const c = fork('./tune.mjs'); c.on('message', x => all.push(x)); c.on('exit', ok); c.send(end); })));
  all.sort((a, b) => a.s - b.s); console.log(all.length, 'rule sets'); for (const x of all.slice(0, 5)) console.log(x.s.toFixed(1), JSON.stringify(x.r), '\n   ', JSON.stringify(x.rules));
}
