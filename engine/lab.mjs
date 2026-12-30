// Balance lab: computer players play many matches and we measure the rules.
// Usage: node lab.mjs [seeds] ['{"rule":value}']
import { TPS } from './engine.mjs'; import { BOTS } from './bots.mjs'; import { play } from './run.mjs';
const N = +(process.argv[2] || 20), rules = JSON.parse(process.argv[3] || '{}'), names = Object.keys(BOTS);
const win = {}, times = []; let first = 0, firstWon = 0, draws = 0, games = 0, ticks = 0; const t0 = performance.now();
for (const a of names) win[a] = {};
for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
  let w = 0;
  for (let s = 1; s <= N; s++) {
    const flip = s % 2, m = flip ? play(names[j], names[i], s, rules) : play(names[i], names[j], s, rules);
    games++; ticks += m.tick; times.push(m.tick / TPS);
    if (m.winner === 2) { draws++; w += .5; } else { if ((m.winner === 0) !== !!flip) w++; if (m.log[0]) { first++; if (m.log[0].lost !== m.winner) firstWon++; } }
  }
  win[names[i]][names[j]] = w / N; win[names[j]][names[i]] = 1 - w / N;
}
const pc = x => String(Math.round(x * 100)).padStart(5), row = n => names.map(k => k === n ? '    -' : pc(win[n][k])).join('');
console.log('win %'.padEnd(10) + names.map(n => n.slice(0, 5).padStart(5)).join('') + '  mean');
for (const n of names) console.log(n.padEnd(10) + row(n) + ' ' + pc(names.filter(k => k !== n).reduce((s, k) => s + win[n][k], 0) / (names.length - 1)));
times.sort((a, b) => a - b); const q = p => Math.round(times[Math.floor(p * (times.length - 1))]);
console.log(`length s: 10% ${q(.1)}  middle ${q(.5)}  90% ${q(.9)} | draws ${draws}/${games} | first tower then win ${Math.round(firstWon / first * 100)}%`);
console.log(`speed: ${Math.round(ticks / (performance.now() - t0) * 1000 / TPS)} match seconds per real second`);
