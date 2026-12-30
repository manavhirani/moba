// Raw match engine: no graphics, no clock, no dependencies.
// State is plain JSON and all quantities are integers, so the same seed and
// the same actions always give the same match.

export const RAW = 1, STRIKE = 2, GUARD = 3, SURGE = 4;
export const TPS = 10; // ticks per second

export const RULES = {
  sourceRate: 200,      // per-mille packets per tick (200 = 2 packets per second)
  pipeTicks: 2,         // ticks for a packet to move one pipe cell
  forgeTicks: 3,        // ticks for a machine to convert one packet
  storeCap: 60,         // packets that one gate can hold
  minWave: 10,          // smallest wave that a gate can release
  laneLength: 100,      // ticks for a wave to cross a lane
  towerHp: 120, heartHp: 200,
  towerArmor: 6,        // power that a tower absorbs from each wave
  edge: 180,            // percent power of a wave type against the type it beats
  hit: [120, 50, 60],   // percent damage to buildings: strike, guard, surge
  freeze: 1,            // ticks of enemy machine stop per surge packet that lands
  parts: 100,           // per-mille parts per tick (100 = 1 part per second)
  cost: { source: 100, forge: 40, valve: 10, repair: 25 },
  sourceStep: 0,        // extra cost for each source that was built before
  relief: 10,           // percent more flow for a team each time it loses a tower
  repairHp: 30, maxSources: 4,
  overtime: 180 * TPS,  // after this, building damage grows
  limit: 720 * TPS,
  comeback: true,       // the team that loses a tower also gets a reward
  instant: false        // experiment: choose the wave type at release
};
export const PERKS = ['flow', 'haste', 'repair', 'strike', 'guard', 'surge'];

function rand(m) { // mulberry32
  let t = m.rng = (m.rng + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return (t ^ t >>> 14) >>> 0;
}
export const roll = (m, n) => rand(m) % n;

// ---------- Network ----------
export function addNode(net, type, o = {}) {
  const n = { id: net.nodes.length, type, buf: 0, wait: 0, acc: 0, out: [], w: [], cw: [], ...o };
  if (type === 'gate') n.store = [0, 0, 0];
  net.nodes.push(n); return n.id;
}
export function addPipe(net, from, to, len) {
  const a = net.nodes[from], b = net.nodes[to];
  if (!a || !b || a === b || a.type === 'gate' || b.type === 'source' || !(Number.isInteger(len) && len > 0)) return -1;
  if (a.type !== 'valve' && a.out.length) return -1; // only a valve can divide the flow
  const id = net.pipes.length; net.pipes.push({ to, cells: new Array(len).fill(0) });
  a.out.push(id); a.w.push(1); a.cw.push(0); return id;
}
const sum = a => a[0] + a[1] + a[2];
function accept(net, n, k, cap) {
  if (n.type !== 'gate') { if (n.buf) return false; n.buf = k; return true; }
  if (k === RAW) { net.vented++; return true; }
  if (sum(n.store) >= cap) return false;
  n.store[k - 2]++; return true;
}
function push(net, n) { // smooth weighted round robin over the free outputs
  let best = -1, total = 0;
  for (let i = 0; i < n.out.length; i++) {
    if (n.w[i] <= 0 || net.pipes[n.out[i]].cells[0]) continue;
    n.cw[i] += n.w[i]; total += n.w[i];
    if (best < 0 || n.cw[i] > n.cw[best]) best = i;
  }
  if (best < 0) return false;
  n.cw[best] -= total; net.pipes[n.out[best]].cells[0] = n.buf; n.buf = 0; return true;
}
function stepNet(m, s) {
  const net = s.net, R = m.rules;
  if (m.tick % R.pipeTicks === 0) for (const p of net.pipes) {
    const c = p.cells, e = c.length - 1;
    if (c[e] && accept(net, net.nodes[p.to], c[e], R.storeCap)) c[e] = 0;
    for (let i = e; i > 0; i--) if (!c[i] && c[i - 1]) { c[i] = c[i - 1]; c[i - 1] = 0; }
  }
  for (const n of net.nodes) {
    if (n.type === 'source') {
      if (n.acc < 1000) n.acc += R.sourceRate * s.flow / 100 | 0;
      if (n.acc >= 1000 && !n.buf) { n.acc -= 1000; n.buf = RAW; net.made++; }
    } else if (n.type === 'forge' && n.buf) {
      if (s.frozen > 0) continue;
      if (n.buf !== n.k) { if (++n.wait < R.forgeTicks) continue; n.wait = 0; n.buf = n.k; }
    }
    if (n.buf) push(net, n);
  }
}
export function packets(net) { // all liquid that is now in the network
  let c = 0;
  for (const p of net.pipes) for (const x of p.cells) if (x) c++;
  for (const n of net.nodes) { if (n.buf) c++; if (n.store) c += sum(n.store); }
  return c;
}

// ---------- Match ----------
export function createMatch(seed, rules = {}) {
  const m = { seed, rng: seed | 0, tick: 0, rules: { ...RULES, ...rules }, waves: [], teams: [], winner: -1, log: [] };
  // Each map is different, but both teams get the same map.
  const len = Array.from({ length: 10 }, () => 5 + roll(m, 14)), laneLen = [0, 1, 2].map(() => m.rules.laneLength + roll(m, 61) - 30);
  m.lanes = laneLen;
  for (let t = 0; t < 2; t++) {
    const net = { nodes: [], pipes: [], made: 0, vented: 0, launched: 0 };
    const mix = addNode(net, 'valve'), route = addNode(net, 'valve');
    for (let i = 0; i < 2; i++) addPipe(net, addNode(net, 'source'), mix, len[i]);
    for (let i = 0; i < 3; i++) { const f = addNode(net, 'forge', { k: STRIKE + i }); addPipe(net, mix, f, len[2 + i]); addPipe(net, f, route, 6); }
    const gates = [];
    for (let i = 0; i < 3; i++) { const g = addNode(net, 'gate', { lane: i }); addPipe(net, route, g, len[5 + i]); gates.push(g); }
    m.teams.push({ net, mix, route, gates, towers: [0, 0, 0].map(() => m.rules.towerHp), heart: m.rules.heartHp, parts: 0, partAcc: 0, frozen: 0, flow: 100, haste: 100, amp: [100, 100, 100], offers: [], sites: [len[8], len[9]] });
  }
  return m;
}

// Actions. An action that is not legal returns false and changes nothing.
export function act(m, t, a) {
  if (m.winner >= 0) return false;
  const s = m.teams[t], net = s.net, R = m.rules;
  if (a.t === 'valve') {
    const n = net.nodes[a.node];
    if (!n || n.type !== 'valve' || a.w.length !== n.out.length || a.w.some(w => !Number.isInteger(w) || w < 0 || w > 100)) return false;
    n.w = a.w.slice(); return true;
  }
  if (a.t === 'release') {
    const g = net.nodes[s.gates[a.lane]];
    if (!g || sum(g.store) < R.minWave) return false;
    let p = g.store; const total = sum(p);
    if (R.instant && a.kind) { p = [0, 0, 0]; p[a.kind - 2] = total; }
    g.store = [0, 0, 0]; net.launched += total;
    m.waves.push({ team: t, lane: a.lane, pos: 0, p }); return true;
  }
  if (a.t === 'build') { // a machine with one pipe to an existing node
    const cost = R.cost[a.type] + (a.len | 0) + (a.type === 'source' ? R.sourceStep * (net.nodes.filter(n => n.type === 'source').length - 2) : 0);
    if (!['source', 'forge', 'valve'].includes(a.type) || !(s.parts >= cost)) return false;
    if (a.type === 'source' && net.nodes.filter(n => n.type === 'source').length >= R.maxSources) return false;
    const to = net.nodes[a.to];
    if (!to || to.type === 'source' || !(Number.isInteger(a.len) && a.len > 0) || a.type === 'forge' && !(a.k >= STRIKE && a.k <= SURGE)) return false;
    addPipe(net, addNode(net, a.type, a.type === 'forge' ? { k: a.k } : {}), a.to, a.len);
    s.parts -= cost; return true;
  }
  if (a.t === 'repair') {
    if (!(s.towers[a.lane] > 0) || s.towers[a.lane] >= R.towerHp || s.parts < R.cost.repair) return false;
    s.parts -= R.cost.repair; s.towers[a.lane] = Math.min(R.towerHp, s.towers[a.lane] + R.repairHp); return true;
  }
  if (a.t === 'pick') {
    const perk = s.offers[0]?.[a.i]; if (!perk) return false;
    s.offers.shift();
    if (perk === 'flow') s.flow += 20;
    else if (perk === 'haste') s.haste += 20;
    else if (perk === 'repair') s.towers = s.towers.map(h => h > 0 ? Math.min(R.towerHp, h + 50) : 0);
    else s.amp[['strike', 'guard', 'surge'].indexOf(perk)] += 25;
    return true;
  }
  return false;
}
function offer(m, t, n) {
  const pool = PERKS.slice(), o = [];
  while (o.length < n) o.push(pool.splice(roll(m, pool.length), 1)[0]);
  m.teams[t].offers.push(o);
}

// Strike beats surge, surge beats guard, guard beats strike.
const BEATS = [2, 0, 1];
function power(m, a, b) {
  const amp = m.teams[a.team].amp, n = sum(b.p); let v = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) v += a.p[i] * b.p[j] * amp[i] * (BEATS[i] === j ? m.rules.edge : 100);
  return Math.floor(v / n);
}
function clash(m, a, b) {
  const x = power(m, a, b), y = power(m, b, a), keep = (w, mine, other) => { w.p = w.p.map(v => mine > other ? Math.floor(v * (mine - other) / mine) : 0); };
  keep(a, x, y); keep(b, y, x);
}
function land(m, w, hits) {
  const foe = m.teams[1 - w.team], amp = m.teams[w.team].amp, R = m.rules;
  let d = 0; for (let i = 0; i < 3; i++) d += w.p[i] * amp[i] * R.hit[i];
  d = Math.floor(d / 10000) - R.towerArmor;
  if (m.tick > R.overtime) d = Math.floor(d * (100 + (m.tick - R.overtime) / 6) / 100);
  hits.push([1 - w.team, w.lane, Math.max(0, d), w.p[2] * R.freeze]);
}
export function step(m) {
  if (m.winner >= 0) return m;
  m.tick++;
  for (const s of m.teams) {
    stepNet(m, s); if (s.frozen > 0) s.frozen--;
    s.partAcc += m.rules.parts; while (s.partAcc >= 1000) { s.partAcc -= 1000; s.parts++; }
  }
  for (const w of m.waves) w.pos += m.teams[w.team].haste;
  for (let l = 0; l < 3; l++) for (;;) { // opposite waves meet
    const L = m.lanes[l] * 100, front = t => m.waves.filter(w => w.lane === l && w.team === t && sum(w.p) > 0).sort((a, b) => b.pos - a.pos)[0];
    const a = front(0), b = front(1);
    if (!a || !b || a.pos + b.pos < L) break;
    clash(m, a, b);
  }
  // All damage in one tick lands together, so no team has an order advantage.
  const hits = [];
  for (const w of m.waves) if (sum(w.p) > 0 && w.pos >= m.lanes[w.lane] * 100) { land(m, w, hits); w.p = [0, 0, 0]; }
  m.waves = m.waves.filter(w => sum(w.p) > 0);
  for (const [t, l, d, f] of hits) {
    const s = m.teams[t]; s.frozen = Math.max(s.frozen, f);
    if (s.towers[l] > 0) {
      s.towers[l] = Math.max(0, s.towers[l] - d);
      if (!s.towers[l]) { m.log.push({ tick: m.tick, lost: t, lane: l }); s.flow += m.rules.relief; offer(m, 1 - t, 3); if (m.rules.comeback) offer(m, t, 2); }
    } else s.heart = Math.max(0, s.heart - d);
  }
  const [a, b] = m.teams;
  if (!a.heart || !b.heart || m.tick >= m.rules.limit) m.winner = a.heart === b.heart ? 2 : a.heart > b.heart ? 0 : 1; // 2 = draw
  return m;
}
