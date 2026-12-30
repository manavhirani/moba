// Abstract test of modular evolution. A "being" is an ordered list of genes.
//   gene = { when: trigger, does: [[effect, share]], how: [up to 3 modifiers] }
// Each decision selects 1 of 3 changes. Question: do beings become different in behavior, and is there one best build?
// Usage: node evolution.mjs [players] [free|commit|commit+upkeep]
import { pathToFileURL } from 'node:url';
export const WHEN = { pulse: 1, hurt: 1.1, low: 1.9, full: 1.5, foeGuard: 1.7, calm: 1.3, chain: .9 }; // rare triggers are stronger
export const DOES = ['strike', 'guard', 'heal', 'charge', 'drain', 'burn', 'slow', 'thorn'];
export const HOW = ['big', 'quick', 'echo', 'leech', 'learn', 'pierce', 'split', 'costly'];
// commit: like chess, a choice closes other choices. A being can have 3 effect types and 4 modifier types, and a modifier stays.
// upkeep: a larger being pays for its size, so more parts are not always better.
export const MODE = { commit: false, upkeep: false };
const BASE = { strike: 6, guard: 6, heal: 3.6, charge: 6, drain: 6, burn: 1.5, slow: 2.2, thorn: 3 };
export const rng = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, s | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const body = g => ({ g, hp: 100, e: 0, sh: 0, burn: 0, slow: 0, thorn: 0, hit: 0, calm: 0, cd: g.map((_, i) => i % 3), n: g.map(() => 0), later: [], out: new Array(8).fill(0) });

const cost = g => MODE.upkeep ? Math.sqrt(1.5 / (.5 + g.reduce((n, q) => n + q.does.reduce((x, d) => x + d[1], 0) * WHEN[q.when] * (1 + .1 * q.how.length), 0))) : 1;
export function duel(a, b) {
  const X = body(a), Y = body(b); let t = 0; X.c = cost(a); Y.c = cost(b);
  for (; t < 160 && X.hp > 0 && Y.hp > 0; t++) {
    const acts = []; // both beings act on the same state
    for (const [m, f] of [[X, Y], [Y, X]]) {
      let fired = false;
      m.g.forEach((g, i) => {
        if ((m.cd[i] -= m.slow > 0 ? .55 : 1) > 0) return;
        const w = g.when, ok = w === 'pulse' || w === 'hurt' && m.hit > 0 || w === 'low' && m.hp < 50 || w === 'full' && m.e > 20 || w === 'foeGuard' && f.sh > 8 || w === 'calm' && m.calm > 3 || w === 'chain' && fired;
        if (!ok) return; fired = true;
        let k = WHEN[w] * m.c, cd = 5; const h = x => g.how.includes(x);
        if (h('big')) { k *= 2; cd *= 2; } if (h('quick')) { k *= .5; cd *= .5; } if (h('learn')) k *= .75 + .05 * Math.min(20, m.n[i]);
        if (h('costly')) { if (m.e >= 6) { m.e -= 6; k *= 1.5; } else k *= .8; } if (h('leech')) k *= .8; if (h('pierce')) k *= .8; if (h('split')) k *= .75; if (h('echo')) k *= .65;
        m.cd[i] = cd; m.n[i]++;
        for (const [d, s] of g.does) { acts.push([m, f, d, k * s * BASE[d], g]); if (h('echo')) m.later.push([t + 3, d, k * s * BASE[d] * .8, g]); }
      });
      m.later = m.later.filter(q => q[0] > t || (acts.push([m, f, q[1], q[2], q[3]]), false));
    }
    X.hit = Y.hit = 0; const hurt = (o, v, pierce) => { if (!pierce) { const s = Math.min(o.sh, v); o.sh -= s; v -= s; } o.hp -= v; if (v > .5) o.hit = v; return v; }, rage = 1 + Math.max(0, t - 80) / 40;
    for (const [m, f, d, v, g] of acts) {
      m.out[DOES.indexOf(d)] += v / BASE[d]; const h = x => g.how.includes(x);
      if (d === 'strike') { const x = hurt(f, v * rage, h('pierce')); if (f.thorn > 0) hurt(m, Math.min(f.thorn, x * .4)); if (h('leech')) m.hp = Math.min(100, m.hp + x * .3); }
      else if (d === 'guard') m.sh = Math.min(40, m.sh + v); else if (d === 'heal') m.hp = Math.min(100, m.hp + v / rage); else if (d === 'charge') m.e = Math.min(60, m.e + v);
      else if (d === 'drain') { const x = Math.min(f.e, v); f.e -= x; m.e = Math.min(60, m.e + x); hurt(f, v * .35 * rage); } else if (d === 'burn') f.burn = Math.min(8, f.burn + v); else if (d === 'slow') f.slow = Math.min(8, f.slow + v); else m.thorn = Math.min(12, m.thorn + v);
      if (h('split')) m.sh = Math.min(40, m.sh + v * .35); if (h('leech') && d !== 'strike') m.hp = Math.min(100, m.hp + v * .1);
    }
    for (const m of [X, Y]) { m.e = Math.min(60, m.e + 1); hurt(m, m.burn * .5 * rage, true); m.burn *= .85; m.sh *= .97; m.thorn *= .97; m.slow = Math.max(0, m.slow - 1); m.calm = m.hit ? 0 : m.calm + 1; }
  }
  return { r: Math.abs(X.hp - Y.hp) < 1e-6 ? .5 : X.hp > Y.hp ? 1 : 0, out: X.out, used: X.n, t };
}
export const start = () => [{ when: 'pulse', does: [['strike', 1]], how: [] }];
const copy = x => JSON.parse(JSON.stringify(x));
// Three possible changes. Genes that were used more are more likely to change ("evolution by use").
export function offers(g, R, used) {
  const of = a => a[Math.floor(R() * a.length)], out = [];
  while (out.length < 3) {
    const q = copy(g), w = q.map((_, i) => 2 + Math.min(20, used?.[i] || 0)); let x = R() * w.reduce((a, b) => a + b), i = 0; while ((x -= w[i]) > 0 && i < q.length - 1) i++;
    const E = new Set(g.flatMap(x => x.does.map(d => d[0]))), H = new Set(g.flatMap(x => x.how)), closed = MODE.commit;
    const eff = closed && E.size >= 3 ? [...E] : DOES, how = closed && H.size >= 4 ? [...H] : HOW;
    const kind = of(['gene', 'gene', 'when', 'how', 'how', 'fuse']);
    if (kind === 'gene') { if (q.length >= 6) continue; q.push({ when: of(Object.keys(WHEN)), does: [[of(eff), 1]], how: [] }); }
    else if (kind === 'when') q[i].when = of(Object.keys(WHEN));
    else if (kind === 'how') { const h = of(how); if (q[i].how.includes(h) || closed && q[i].how.length >= 3) continue; if (q[i].how.length >= 3) q[i].how.splice(Math.floor(R() * 3), 1); q[i].how.push(h); }
    else { // fusion: two genes become one, and a slot becomes free
      if (q.length < 3) continue; const j = Math.floor(R() * q.length); if (i === j) continue; const m = {}; for (const [d, s] of [...q[i].does, ...q[j].does]) m[d] = Math.min(1.5, (m[d] || 0) + s * .75);
      const e = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3); q[i] = { when: q[i].when, does: e, how: [...new Set([...q[i].how, ...q[j].how])].slice(0, 3) }; q.splice(j, 1);
    }
    out.push(q);
  }
  return out;
}
// A player who thinks: selects the change that does best against the rivals that this player meets.
export function grow(seed, n, rivals, force = -1, marks = {}) {
  const R = rng(seed), L = rng(seed * 31 + 7); let g = start(), used;
  for (let k = 1; k <= n; k++) {
    const o = offers(g, R, used), foes = rivals.length ? [0, 1, 2].map(() => rivals[Math.floor(L() * rivals.length)]) : [];
    const s = o.map(q => foes.reduce((a, f) => a + duel(q, f).r, 0) + L() * .5), order = [0, 1, 2].sort((a, b) => s[b] - s[a]);
    g = o[order[k === force ? 1 : 0]]; if (foes[0]) used = duel(g, foes[0]).used; if (marks.at?.includes(k)) marks.on(k, g);
  }
  return g;
}
// Behavior = what a being does against fixed test rivals, not which parts it has.
export const behavior = (g, probes) => probes.flatMap(p => { const o = duel(g, p).out, n = Math.hypot(...o) || 1; return o.map(v => v / n); });
export const apart = (a, b) => { let d = 0, x = 0, y = 0; a.forEach((v, i) => { d += v * b[i]; x += v * v; y += b[i] * b[i]; }); return 1 - d / Math.sqrt(x * y || 1); };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[3] || 'free'; MODE.commit = mode.includes('commit'); MODE.upkeep = mode.includes('upkeep'); console.log('mode:', mode);
  const P = +(process.argv[2] || 60), at = [5, 20, 40, 72], rand = (s, n) => { const R = rng(s); let g = start(); for (let i = 0; i < n; i++) g = offers(g, R)[0]; return g; };
  const rivals = Array.from({ length: 40 }, (_, i) => rand(5000 + i, 6 + i)), probes = Array.from({ length: 8 }, (_, i) => rand(9000 + i, 25)), snap = Object.fromEntries(at.map(k => [k, []]));
  for (let i = 0; i < P; i++) grow(i + 1, 72, rivals, -1, { at, on: (k, g) => snap[k].push(copy(g)) });
  console.log('decisions | mean difference | players with a near twin | best build wins | middle 80% of builds win');
  for (const k of at) {
    const B = snap[k].map(g => behavior(g, probes)); let D = [], twin = 0; B.forEach((a, i) => { let m = 9; B.forEach((b, j) => { if (i !== j) { const d = apart(a, b); D.push(d); m = Math.min(m, d); } }); if (m < .05) twin++; });
    const w = snap[k].map((a, i) => mean(snap[k].filter((_, j) => j !== i).map(b => duel(a, b).r))).sort((a, b) => a - b), pc = x => Math.round(x * 100) + '%';
    console.log(String(k).padStart(9), '|', pc(mean(D)).padStart(15), '|', pc(twin / P).padStart(24), '|', pc(w.at(-1)).padStart(15), '|', pc(w[Math.floor(P * .1)]), 'to', pc(w[Math.floor(P * .9)]));
  }
  console.log('change one decision, then compare the final being:', [3, 20, 40, 65].map(f => `#${f} ${Math.round(mean(Array.from({ length: 20 }, (_, i) => apart(behavior(grow(i + 1, 72, rivals), probes), behavior(grow(i + 1, 72, rivals, f), probes)))) * 100)}%`).join('  '));
  // Is the best build beatable? Twelve players now grow only against it, with 30 decisions.
  const last = snap[72], rate = last.map((a, i) => mean(last.filter((_, j) => j !== i).map(b => duel(a, b).r))), top = last[rate.indexOf(Math.max(...rate))];
  const anti = Array.from({ length: 12 }, (_, i) => grow(700 + i, 30, [top])); console.log(`built to beat the best build: ${anti.filter(g => duel(g, top).r === 1).length} of 12 succeed in 30 decisions; those builds win ${Math.round(mean(anti.flatMap(g => last.map(b => duel(g, b).r))) * 100)}% against all others`);
  const count = f => { const c = {}; for (const g of snap[72]) for (const x of new Set(g.flatMap(f))) c[x] = (c[x] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + Math.round(v / P * 100) + '%').join(', '); };
  console.log('effects:', count(g => g.does.map(d => d[0]))); console.log('modifiers:', count(g => g.how)); console.log('triggers:', count(g => [g.when]));
  console.log('example:', JSON.stringify(snap[72][0]));
}
