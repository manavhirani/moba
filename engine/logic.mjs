// The logic that a player builds. A program is plain JSON:
//   { main: [rule], fn: { NAME: [rule] } }
//   rule = { if: [[sensor, arg, '>' or '<', number or [sensor, arg]]], do: [action, arg] }
// All conditions of a rule must be true. Rules run from top to bottom, twice per second.
// mix and route rules add weight, so rules combine instead of replacing each other.
// Lanes: 0, 1, 2, 'weak' (weakest enemy tower), 'danger' (largest threat), 'L' (the lane of this function).
import { SURGE, STRIKE } from './engine.mjs';
const sum = p => p[0] + p[1] + p[2], top = a => a.reduce((b, x, i) => x > a[b] ? i : b, 0);
const store = (s, l) => s.net.nodes[s.gates[l]].store;
const coming = (m, t, l) => m.waves.reduce((n, w) => w.team !== t && w.lane === l ? n + sum(w.p) : n, 0);

export const SENSORS = { // name: [argument type, largest useful value, read]
  charge: ['lane', 60, (m, t, l) => sum(store(m.teams[t], l))],
  foeCharge: ['lane', 60, (m, t, l) => sum(store(m.teams[1 - t], l))],
  incoming: ['lane', 60, (m, t, l) => coming(m, t, l)],
  tower: ['lane', 120, (m, t, l) => m.teams[t].towers[l]],
  foeTower: ['lane', 120, (m, t, l) => m.teams[1 - t].towers[l]],
  foeHas: ['kind', 90, (m, t, k) => { let n = 0; for (let l = 0; l < 3; l++) n += store(m.teams[1 - t], l)[k - 2]; for (const w of m.waves) if (w.team !== t) n += w.p[k - 2]; return n; }],
  parts: ['none', 150, (m, t) => m.teams[t].parts],
  sources: ['none', 4, (m, t) => m.teams[t].net.nodes.filter(n => n.type === 'source').length],
  time: ['none', 400, m => m.tick / 10 | 0]
};
export const ACTIONS = { mix: 'kind', route: 'lane', fire: 'lane', repair: 'lane', grow: 'none', perk: 'perk', each: 'fn' };

export const size = p => [p.main, ...Object.values(p.fn || {})].flat().reduce((n, r) => n + 1 + r.if.length, 0);

export function run(p, m, t) {
  const me = m.teams[t], foe = m.teams[1 - t], out = [], mix = [0, 0, 0], route = [0, 0, 0]; let fuel = 300;
  const lane = (a, L) => a === 'L' ? L : a === 'weak' ? top(foe.towers.map(h => -h)) : a === 'danger' ? top([0, 1, 2].map(l => coming(m, t, l) * 2 + sum(store(foe, l)))) : a;
  const read = (s, a, L) => { const S = SENSORS[s]; return S[2](m, t, S[0] === 'lane' ? lane(a, L) : a); };
  const exec = (rules, L, depth) => {
    for (const r of rules || []) {
      if (--fuel < 0) return; // a program can never hang the match
      if (!r.if.every(([s, a, op, v]) => { const x = read(s, a, L), y = Array.isArray(v) ? read(v[0], v[1], L) : v; return op === '>' ? x > y : x < y; })) continue;
      const [k, a] = r.do;
      if (k === 'mix') mix[a - STRIKE]++; else if (k === 'route') route[lane(a, L)]++;
      else if (k === 'fire') out.push({ t: 'release', lane: lane(a, L) }); else if (k === 'repair') out.push({ t: 'repair', lane: lane(a, L) });
      else if (k === 'grow') { const n = SENSORS.sources[2](m, t); if (n < 4) out.push({ t: 'build', type: 'source', to: me.mix, len: me.sites[n - 2] }); }
      else if (k === 'perk') { const i = me.offers[0]?.indexOf(a) ?? -1; if (i >= 0) out.push({ t: 'pick', i }); }
      else if (k === 'each' && depth < 3) for (let l = 0; l < 3; l++) exec(p.fn?.[a], l, depth + 1);
    }
  };
  exec(p.main, 0, 0);
  if (sum(mix)) out.push({ t: 'valve', node: me.mix, w: mix });
  if (sum(route)) out.push({ t: 'valve', node: me.route, w: route });
  if (me.offers.length && !out.some(a => a.t === 'pick')) out.push({ t: 'pick', i: 0 });
  return out;
}
export const player = p => (m, t) => run(p, m, t);

// Hand-written examples, from a first lesson to a reusable function.
const S = STRIKE, G = STRIKE + 1, U = SURGE;
export const LESSONS = {
  first: { main: [{ if: [], do: ['mix', S] }, { if: [], do: ['each', 'A'] }], fn: { A: [{ if: [['charge', 'L', '>', 30]], do: ['fire', 'L'] }] } },
  answer: { main: [{ if: [], do: ['mix', S] }, { if: [], do: ['mix', G] }, { if: [], do: ['mix', U] }, { if: [], do: ['route', 'danger'] }, { if: [], do: ['route', 'weak'] }, { if: [], do: ['each', 'A'] }], fn: { A: [{ if: [['charge', 'L', '>', 30]], do: ['fire', 'L'] }] } },
  planner: { main: [{ if: [['sources', 0, '<', 3]], do: ['grow', 0] }, { if: [['sources', 0, '>', 2]], do: ['repair', 'danger'] }, { if: [], do: ['mix', S] }, { if: [], do: ['mix', G] }, { if: [], do: ['mix', U] }, { if: [['foeHas', S, '>', 25]], do: ['mix', G] }, { if: [['foeHas', G, '>', 25]], do: ['mix', U] }, { if: [], do: ['route', 'weak'] }, { if: [], do: ['each', 'A'] }],
    fn: { A: [{ if: [['incoming', 'L', '>', 5]], do: ['route', 'L'] }, { if: [['incoming', 'L', '>', 5]], do: ['fire', 'L'] }, { if: [['charge', 'L', '>', 40]], do: ['fire', 'L'] }] } }
};
