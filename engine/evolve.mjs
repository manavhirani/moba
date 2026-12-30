// Does more logic win more? A search improves programs for different block limits.
// Usage: node evolve.mjs <seconds>
import { fork } from 'node:child_process'; import { writeFileSync } from 'node:fs';
import { SENSORS, ACTIONS, LESSONS, size, player } from './logic.mjs'; import { PERKS } from './engine.mjs'; import { play } from './run.mjs';
const FOES = ['spread', 'balanced', 'counter', 'waiter', 'greedy'], R = n => Math.floor(Math.random() * n), of = a => a[R(a.length)], copy = x => JSON.parse(JSON.stringify(x));
const arg = (type, inFn) => type === 'lane' ? of(inFn ? ['L', 'L', 'L', 'weak', 'danger'] : ['weak', 'danger', 0, 1, 2]) : type === 'kind' ? 2 + R(3) : type === 'perk' ? of(PERKS) : type === 'fn' ? of(['A', 'B']) : 0;
const cond = f => { const s = of(Object.keys(SENSORS)), [ty, max] = SENSORS[s]; const o = R(4) ? null : of(Object.keys(SENSORS).filter(k => SENSORS[k][0] === ty)); return [s, arg(ty, f), of(['>', '<']), o ? [o, arg(ty, f)] : R(max + 1)]; };
const rule = f => { const a = of(Object.keys(ACTIONS).filter(k => !f || k !== 'each')); return { if: Array.from({ length: R(3) }, () => cond(f)), do: [a, arg(ACTIONS[a], f)] }; };
function mutate(p, max) {
  for (;;) {
    const q = copy(p); for (let n = 1 + R(3); n--;) {
      const name = of(['main', 'A', 'B']), f = name !== 'main', L = f ? (q.fn[name] ||= []) : q.main, i = R(L.length), x = L[i], c = R(6);
      if (c === 0 || !x) L.splice(R(L.length + 1), 0, rule(f)); else if (c === 1) L.splice(i, 1); else if (c === 2) x.if.push(cond(f)); else if (c === 3) x.if.splice(R(x.if.length), 1);
      else if (c === 4 && x.if.length) { const k = of(x.if); if (typeof k[3] === 'number') k[3] = Math.max(0, k[3] + R(31) - 15); else k[2] = of(['>', '<']); } else x.do = rule(f).do;
    }
    if (size(q) <= max) return q;
  }
}
const result = (m, t) => m.winner === t ? 1 : m.winner === 2 ? .5 : 0;
export function rate(p, foes, seeds) { let w = 0, n = 0, soft = 0; for (const f of foes) for (const s of seeds) { const t = s % 2, m = t ? play(f, player(p), s) : play(player(p), f, s); w += result(m, t); const v = x => x.heart + x.towers.reduce((a, b) => a + b); soft += (v(m.teams[t]) - v(m.teams[1 - t])) / 560; n++; } return [w / n, w / n + .3 * soft / n]; }
if (process.send) process.on('message', ({ max, end }) => {
  let best = copy(LESSONS.first), n = 0, base = 1; const pick = () => [base * 2 + 1, base * 2 + 2].map(x => x % 400 + 1); let sc = -1, seeds = pick();
  while (Date.now() < end) { if (n++ % 40 === 0) { base++; seeds = pick(); sc = rate(best, FOES, seeds)[1]; } const q = mutate(best, max), s = rate(q, FOES, seeds)[1]; if (s >= sc) { best = q; sc = s; } } // new maps often, so it cannot learn one map
  process.send({ max, n, best, fresh: rate(best, FOES, [1001, 1002, 1003, 1004, 1005, 1006])[0] }); process.disconnect();
});
else if (process.argv[1].endsWith('evolve.mjs')) {
  const pc = x => Math.round(x * 100) + '%', fresh = [1001, 1002, 1003, 1004, 1005, 1006];
  for (const [k, p] of Object.entries(LESSONS)) console.log(`hand-written "${k}" ${size(p)} blocks: ${pc(rate(p, FOES, fresh)[0])} against bots on new maps`);
  const end = Date.now() + 1000 * (process.argv[2] || 40), res = await Promise.all([4, 8, 16, 32].map(max => new Promise(ok => { const c = fork('./evolve.mjs'); c.on('message', ok); c.send({ max, end }); })));
  for (const r of res) console.log(`evolved, limit ${r.max} (${r.n} trials): ${pc(r.fresh)} against bots on new maps; against the others: ${res.map(o => o === r ? '-' : pc(rate(r.best, [player(o.best)], [2001, 2002, 2003, 2004, 2005, 2006])[0])).join(' ')}`);
  writeFileSync('champions.json', JSON.stringify(Object.fromEntries(res.map(r => [r.max, r.best])), null, 1));
}
