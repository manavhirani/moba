// Computer players. Each one is a pure strategy that tests one idea about the rules.
import { STRIKE } from './engine.mjs';
const total = p => p[0] + p[1] + p[2], arg = (a, f) => a.reduce((b, x, i) => f(x, a[b]) ? i : b, 0);
const COUNTER = [1, 2, 0]; // guard beats strike, surge beats guard, strike beats surge

function kit(m, t) {
  const me = m.teams[t], foe = m.teams[1 - t], out = [];
  const store = (s, l) => s.net.nodes[s.gates[l]].store;
  return {
    m, t, me, foe, out, store,
    mix: w => out.push({ t: 'valve', node: me.mix, w }), route: w => out.push({ t: 'valve', node: me.route, w }),
    fire(min) { for (let l = 0; l < 3; l++) if (total(store(me, l)) >= min) out.push({ t: 'release', lane: l }); },
    weakest: () => arg(foe.towers, (a, b) => a < b),
    threat() { const p = [0, 0, 0]; for (let l = 0; l < 3; l++) store(foe, l).forEach((v, i) => p[i] += v); for (const w of m.waves) if (w.team !== t) w.p.forEach((v, i) => p[i] += v); return p; },
    danger() { const p = [0, 1, 2].map(l => total(store(foe, l))); for (const w of m.waves) if (w.team !== t) p[w.lane] += total(w.p); return p; },
    perk(like) { const o = me.offers[0]; if (o) out.push({ t: 'pick', i: Math.max(0, o.findIndex(x => like.includes(x))) }); },
    repair() { const l = arg(me.towers, (a, b) => a > 0 && (b <= 0 || a < b)); out.push({ t: 'repair', lane: l }); },
    grow() { const n = me.net.nodes.filter(x => x.type === 'source').length; if (n < 4) out.push({ t: 'build', type: 'source', to: me.mix, len: me.sites[n - 2] }); else return false; return true; }
  };
}
const only = (i, name) => k => { const w = [0, 0, 0]; w[i] = 1; k.mix(w); const r = [0, 0, 0]; r[k.weakest()] = 1; k.route(r); k.fire(40); k.perk([name, 'flow']); k.repair(); };
const counterMix = k => { const p = k.threat(), w = [1, 1, 1]; if (total(p) > 10) w[COUNTER[arg(p, (a, b) => a > b)]] = 6; return w; };

export const BOTS = {
  strike: only(0, 'strike'), guard: only(1, 'guard'), surge: only(2, 'surge'),
  spread(k) { k.mix([1, 0, 0]); k.route([1, 1, 1]); k.fire(30); k.perk(['strike', 'flow']); k.repair(); },
  balanced(k) { k.mix([1, 1, 1]); const r = [1, 1, 1]; r[k.weakest()] = 3; k.route(r); k.fire(35); k.perk(['flow']); k.repair(); },
  counter(k) { k.mix(counterMix(k)); const d = k.danger(), r = [1, 1, 1]; r[arg(d, (a, b) => a > b)] += 3; r[k.weakest()] += 2; k.route(r); k.fire(30); k.perk(['flow']); k.repair(); },
  // Never moves first: answers a wave, or releases only when the gate is full.
  waiter(k) {
    k.mix(counterMix(k)); const d = k.danger(); k.route(d.map(x => 1 + (x > 10 ? 3 : 0)));
    for (let l = 0; l < 3; l++) {
      const e = k.m.waves.find(w => w.team !== k.t && w.lane === l);
      if (e) k.out.push({ t: 'release', lane: l, kind: STRIKE + COUNTER[arg(e.p, (a, b) => a > b)] });
      else if (!k.m.rules.instant && total(k.store(k.me, l)) >= 60) k.out.push({ t: 'release', lane: l });
      else if (k.m.rules.instant && total(k.store(k.me, l)) >= 60 && k.m.tick % 50 === 0) k.out.push({ t: 'release', lane: l, kind: STRIKE });
    }
    k.perk(['flow']); k.repair();
  },
  // Builds the economy first, then attacks.
  greedy(k) {
    const growing = k.grow(), d = k.danger();
    if (growing) { k.mix([0, 1, 0]); k.route(d.map(x => 1 + (x > 5 ? 4 : 0))); } else { k.mix([3, 1, 1]); const r = [1, 1, 1]; r[k.weakest()] = 4; k.route(r); k.repair(); }
    k.fire(growing ? 20 : 40); k.perk(['flow']);
  }
};
export const decide = (name, m, t) => { const k = kit(m, t); BOTS[name](k); return k.out; };
