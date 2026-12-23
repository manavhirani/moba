'use strict';
// ---------- World and tuning ----------
const W = 3000, H = 1300, HALF = 235, DT = 1 / 60;
const laneY = x => H / 2 + 130 * Math.sin(x / W * Math.PI * 2);
const COL = ['#2456d6', '#d9301f'], DARK = ['#142f7d', '#7d1710'], PALE = ['#9cc0ff', '#ffb39c'];
const NAMES = ['Wren', 'Morrow'];
const HERO = { r: 24, hp: 620, dmg: 56, rng: 185, as: 0.85, spd: 215 };
const MINION = {
  melee: { r: 15, hp: 270, dmg: 13, rng: 48, as: 1.1, spd: 105 },
  ranged: { r: 13, hp: 180, dmg: 20, rng: 190, as: 1.4, spd: 105 }
};
const TOWER = { r: 40, hp: 1500, dmg: 95, rng: 300, as: 1.1 };
const CORE = { r: 58, hp: 1800 };
const REWARD = { min: 22, hero: 110, tow: 120, core: 0 };
const SKILLS = {
  q: { name: 'Lance', cd: 5, lvl: 1 },   // piercing skillshot
  w: { name: 'Guard', cd: 12, lvl: 1 },  // shield and speed
  e: { name: 'Dash', cd: 9, lvl: 1 },    // quick move
  r: { name: 'Quake', cd: 38, lvl: 3 }   // area damage and slow
};
const need = l => 70 + l * 55;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- State: plain JSON only. Units refer to each other by id. ----------
let S;
function newGame(mode) {
  S = { mode, t: 0, id: 1, wave: 3, u: [], shots: [], fx: [], kills: [0, 0], win: -1, note: '', noteT: 0 };
  for (const t of [0, 1]) {
    const X = x => t ? W - x : x;
    const add = (k, x, o) => S.u.push({ id: S.id++, k, t, x: X(x), y: laneY(X(x)), cd: 0, ...o, mh: o.hp });
    add('core', 190, CORE);
    add('tow', 560, { ...TOWER, n: 1 });
    add('tow', 1060, { ...TOWER, n: 0 });
    add('hero', 330, { ...HERO, lvl: 1, xp: 0, dead: 0, sh: 0, shT: 0, slow: 0, haste: 0, dash: 0, dx: t ? -1 : 1, dy: 0, recall: 0, s: { q: 0, w: 0, e: 0, r: 0 }, back: false, walk: 0 });
  }
}
const byId = id => S.u.find(u => u.id === id);
const hero = t => S.u.find(u => u.k === 'hero' && u.t === t);
const alive = u => u && u.hp > 0;
function say(s) { S.note = s; S.noteT = 2.6; }
const fx = (k, x, y, life, o) => S.fx.push({ k, x, y, life, max: life, ...o });

// The outer tower protects the inner tower, which protects the core.
function shielded(u) {
  if (u.k === 'core') return S.u.some(o => o.k === 'tow' && o.t === u.t);
  return u.k === 'tow' && u.n === 1 && S.u.some(o => o.k === 'tow' && o.t === u.t && o.n === 0);
}
const enemies = (u, range) => S.u.filter(o => o.t !== u.t && alive(o) && !shielded(o) && dist(u, o) - o.r <= range);
function nearest(u, range, rank) {
  let best = null, score = Infinity;
  for (const o of enemies(u, range)) {
    const v = dist(u, o) + (rank ? rank[o.k] || 0 : 0);
    if (v < score) { score = v; best = o; }
  }
  return best;
}

// ---------- Rules ----------
function hurt(o, n, src) {
  if (!alive(o) || shielded(o)) return;
  if (o.sh > 0) { const a = Math.min(o.sh, n); o.sh -= a; n -= a; }
  o.hp -= n; o.recall = 0; o.hit = 0.12;
  if (src && src.k === 'hero') {
    fx('num', o.x, o.y - o.r - 24, 0.7, { v: Math.round(n), c: src.t });
    // A tower defends its hero.
    if (o.k === 'hero') for (const w of S.u) if (w.k === 'tow' && w.t === o.t && dist(w, src) < w.rng) { w.focus = src.id; w.focusT = 2; }
  }
  if (o.hp <= 0) die(o, src);
}
function die(o) {
  o.hp = 0;
  fx('puff', o.x, o.y, 0.5, { r: o.r * 2, c: o.t });
  const h = hero(1 - o.t);
  if (alive(h) && dist(h, o) < 750) gain(h, REWARD[o.k]);
  if (o.k === 'hero') {
    o.dead = 5 + o.lvl * 1.4; S.kills[1 - o.t]++; say(NAMES[o.t] + ' is defeated');
  } else if (o.k === 'tow') say((o.t ? 'Red' : 'Blue') + ' tower destroyed');
  else if (o.k === 'core' && S.win < 0) S.win = 1 - o.t;
}
function gain(h, n) {
  if (h.lvl >= 10) return;
  h.xp += n;
  while (h.lvl < 10 && h.xp >= need(h.lvl)) {
    h.xp -= need(h.lvl); h.lvl++; h.mh += 70; h.hp += 70; h.dmg += 7;
    fx('ring', h.x, h.y, 0.6, { r: 80, c: h.t });
  }
}
function attack(u, o) {
  if (u.cd > 0) return;
  u.cd = u.as; u.swing = 0.18; u.recall = 0;
  if (o.x !== u.x) u.dx = Math.sign(o.x - u.x);
  if (u.k === 'min' && u.rng < 60) hurt(o, u.dmg, u);
  else S.shots.push({ k: u.k, x: u.x, y: u.y - (u.k === 'tow' ? 95 : 20), to: o.id, from: u.id, t: u.t, dmg: u.dmg, v: 620 });
}
function cast(h, k, ax, ay) {
  if (!alive(h) || h.s[k] > 0 || h.lvl < SKILLS[k].lvl) return false;
  const d = Math.hypot(ax, ay) || 1; ax /= d; ay /= d;
  h.s[k] = SKILLS[k].cd * (1 - h.lvl * 0.025); h.recall = 0;
  if (k === 'q') { S.shots.push({ k: 'lance', x: h.x, y: h.y, vx: ax * 780, vy: ay * 780, life: 0.72, from: h.id, t: h.t, dmg: 75 + h.lvl * 20, seen: [] }); h.swing = 0.18; }
  if (k === 'w') { h.sh = 110 + h.lvl * 25; h.shT = 3.5; h.haste = 1.6; }
  if (k === 'e') { h.dash = 0.2; h.ex = ax; h.ey = ay; fx('puff', h.x, h.y, 0.4, { r: 40, c: h.t }); }
  if (k === 'r') {
    fx('quake', h.x, h.y, 0.7, { r: 250, c: h.t });
    for (const o of enemies(h, 250)) { hurt(o, (o.k === 'tow' || o.k === 'core' ? 0.4 : 1) * (150 + h.lvl * 30), h); o.slow = 2; }
  }
  return true;
}
function go(u, dx, dy) {
  const d = Math.hypot(dx, dy); if (d < 0.01) return;
  const v = u.spd * (u.slow > 0 ? 0.55 : 1) * (u.haste > 0 ? 1.35 : 1) * DT;
  u.x += dx / d * v; u.y += dy / d * v; u.walk = (u.walk || 0) + v; u.recall = 0;
  if (Math.abs(dx / d) > 0.2) u.dx = Math.sign(dx);
}
function confine(u) {
  u.x = clamp(u.x, 70, W - 70);
  const c = laneY(u.x); u.y = clamp(u.y, c - HALF + u.r, c + HALF - u.r);
}

// ---------- Computer hero ----------
function think(h) {
  const dir = h.t ? -1 : 1, foe = hero(1 - h.t), home = { x: h.t ? W - 150 : 150 };
  home.y = laneY(home.x) + 90;
  const pct = h.hp / h.mh, near = alive(foe) ? dist(h, foe) : 1e9;
  if (pct < 0.28) h.back = true; if (pct > 0.9) h.back = false;
  if (h.back) {
    if (near < 330) { cast(h, 'w', 1, 0); cast(h, 'e', -dir, 0); }
    if (dist(h, home) > 20) go(h, home.x - h.x, home.y - h.y);
    return;
  }
  // Do not enter tower range without friendly minions to take the shots.
  const mates = S.u.filter(o => o.t === h.t && o.k === 'min' && alive(o));
  const tower = S.u.filter(o => o.t !== h.t && o.k === 'tow').sort((a, b) => dist(a, h) - dist(b, h))[0];
  const safe = !tower || mates.some(m => dist(m, tower) < tower.rng);
  if (!safe && dist(h, tower) < tower.rng + 45) return go(h, -dir, 0);
  if (near < 470) {
    if (h.s.q <= 0 && Math.random() < 0.03) {
      const lead = foe.walk !== h.seen ? 40 * foe.dx : 0;
      cast(h, 'q', foe.x + lead - h.x + (Math.random() - 0.5) * 90, foe.y - h.y + (Math.random() - 0.5) * 90);
    }
    h.seen = foe.walk;
    if (near < 215) cast(h, 'r', 1, 0);
    if (near < 230 && pct < 0.6) cast(h, 'w', 1, 0);
    const win = pct + h.lvl * 0.1 > foe.hp / foe.mh + foe.lvl * 0.1 - 0.12;
    if (win && (!tower || dist(foe, tower) > tower.rng || foe.hp / foe.mh < 0.3 && safe)) {
      if (near < h.rng + foe.r - 8) attack(h, foe); else go(h, foe.x - h.x, foe.y - h.y);
      return;
    }
    if (!win && near < 260) return go(h, -dir, 0);
  }
  const o = nearest(h, h.rng);
  if (o) { attack(h, o); if (h.s.q <= 0 && o.k === 'min' && enemies(h, 400).length > 3) cast(h, 'q', o.x - h.x, o.y - h.y); return; }
  const front = mates.length ? Math.max(...mates.map(m => m.x * dir)) * dir : (h.t ? W - 1060 : 1060);
  const gx = front - dir * 70, gy = laneY(gx) + (h.t ? -45 : 45);
  if (Math.hypot(gx - h.x, gy - h.y) > 24) go(h, gx - h.x, gy - h.y);
}

// ---------- Player ----------
const input = { dx: 0, dy: 0, order: null, atk: false, mx: 0, my: 0, mouse: false, keys: {} };
function control(h) {
  const K = input.keys;
  let dx = input.dx + (K.arrowright ? 1 : 0) - (K.arrowleft ? 1 : 0), dy = input.dy + (K.arrowdown ? 1 : 0) - (K.arrowup ? 1 : 0);
  if (dx || dy) { input.order = null; go(h, dx, dy); if (input.atk) { const o = nearest(h, h.rng, RANK); if (o) attack(h, o); } return; }
  const g = input.order;
  if (g && g.id) {
    const o = byId(g.id);
    if (!alive(o) || shielded(o)) input.order = null;
    else if (dist(h, o) - o.r <= h.rng) attack(h, o);
    else go(h, o.x - h.x, o.y - h.y);
    return;
  }
  if (g) {
    if (Math.hypot(g.x - h.x, g.y - h.y) < 6) input.order = null;
    else { const x = h.x, y = h.y; go(h, g.x - h.x, g.y - h.y); confine(h); if (Math.hypot(h.x - x, h.y - y) < 0.4) input.order = null; }
    return;
  }
  if (h.recall > 0) return;
  let o = nearest(h, h.rng, RANK);
  if (o) attack(h, o);
  else if (input.atk && (o = nearest(h, 480, RANK))) go(h, o.x - h.x, o.y - h.y);
}
const RANK = { hero: -120, min: 0, tow: 60, core: 60 };
function useSkill(k) {
  if (S.mode !== 'play' || paused || S.win >= 0) return;
  const h = hero(0);
  if (!alive(h)) return;
  if (k === 'b') { input.order = null; h.recall = 3.5; return; }
  let ax = h.dx, ay = 0;
  if (input.mouse) { ax = input.mx / view.s + view.x - h.x; ay = input.my / view.s + view.y - h.y; }
  else if (k === 'e' && (input.dx || input.dy)) { ax = input.dx; ay = input.dy; }
  else if (k === 'q') { const o = nearest(h, 540, { hero: -400, tow: 300, core: 300 }); if (o) { ax = o.x - h.x; ay = o.y - h.y; } }
  cast(h, k, ax, ay);
}

// ---------- Step ----------
function step() {
  S.t += DT; S.noteT -= DT;
  if ((S.wave -= DT) <= 0) {
    S.wave = 20;
    for (const t of [0, 1]) for (let i = 0; i < 5; i++) {
      const m = i < 3 ? MINION.melee : MINION.ranged, x = 300 - i * 34, X = t ? W - x : x;
      const g = 1 + S.t / 300;
      S.u.push({ id: S.id++, k: 'min', t, ...m, hp: m.hp * g, mh: m.hp * g, dmg: m.dmg * g, x: X, y: laneY(X) + 75 + (i % 2 ? 14 : -14), cd: 0, dx: t ? -1 : 1, walk: i * 9 });
    }
  }
  for (const u of S.u) {
    u.cd = Math.max(0, u.cd - DT); u.hit = Math.max(0, (u.hit || 0) - DT); u.swing = Math.max(0, (u.swing || 0) - DT); u.slow = Math.max(0, (u.slow || 0) - DT);
    if (u.k === 'hero') {
      for (const k in u.s) u.s[k] = Math.max(0, u.s[k] - DT);
      if (u.hp <= 0) {
        if ((u.dead -= DT) <= 0) { u.x = u.t ? W - 150 : 150; u.y = laneY(u.x) + 90; u.hp = u.mh; u.back = false; u.sh = 0; if (!u.t) input.order = null; }
        continue;
      }
      u.haste = Math.max(0, u.haste - DT); if ((u.shT -= DT) <= 0) u.sh = 0;
      const base = Math.abs(u.x - (u.t ? W : 0)) < 420;
      u.hp = Math.min(u.mh, u.hp + u.mh * (base ? 0.14 : 0.003) * DT);
      if (u.recall > 0 && (u.recall -= DT) <= 0) { u.recall = 0; u.x = u.t ? W - 150 : 150; u.y = laneY(u.x) + 90; fx('ring', u.x, u.y, 0.6, { r: 90, c: u.t }); }
      if (u.dash > 0) { u.dash -= DT; u.x += u.ex * 1150 * DT; u.y += u.ey * 1150 * DT; }
      else if (u.t === 0 && S.mode === 'play') control(u); else think(u);
      confine(u);
    } else if (u.k === 'min' && u.hp > 0) {
      const o = nearest(u, 250, { hero: 130, tow: 0 });
      if (o && dist(u, o) - o.r <= u.rng) attack(u, o);
      else if (o) go(u, o.x - u.x, o.y - u.y);
      else { const dx = u.t ? -1 : 1; go(u, 60 * dx, laneY(u.x + 60 * dx) + (u.id % 5 - 2) * 14 - u.y); }
      confine(u);
    } else if (u.k === 'tow' && u.hp > 0) {
      u.focusT = (u.focusT || 0) - DT;
      let o = u.focusT > 0 ? byId(u.focus) : null;
      if (!alive(o) || dist(u, o) - o.r > u.rng) o = nearest(u, u.rng, { hero: 1000 });
      u.aim = o ? o.id : 0;
      if (o) attack(u, o);
    }
  }
  // Keep units apart.
  const b = S.u.filter(alive);
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
    const p = b[i], q = b[j], d = dist(p, q) || 1, m = (p.r + q.r) * 0.9 - d;
    if (m <= 0) continue;
    const ps = p.k === 'tow' || p.k === 'core', qs = q.k === 'tow' || q.k === 'core'; if (ps && qs) continue;
    const nx = (p.x - q.x) / d, ny = (p.y - q.y) / d || 0.1, f = ps || qs ? 1 : 0.3;
    // The sideways push lets a unit slide around a tower.
    if (!ps) { p.x += nx * m * f - (qs ? ny * 1.2 : 0); p.y += ny * m * f + (qs ? nx * 1.2 : 0); }
    if (!qs) { q.x -= nx * m * f - (ps ? ny * 1.2 : 0); q.y -= ny * m * f + (ps ? nx * 1.2 : 0); }
  }
  for (const s of S.shots) {
    const src = byId(s.from);
    if (s.k === 'lance') {
      s.x += s.vx * DT; s.y += s.vy * DT; s.life -= DT;
      for (const o of S.u) if (o.t !== s.t && alive(o) && o.k !== 'tow' && o.k !== 'core' && !s.seen.includes(o.id) && dist(s, o) < o.r + 20) { s.seen.push(o.id); hurt(o, s.dmg, src); }
      continue;
    }
    const o = byId(s.to);
    if (!alive(o)) { s.life = 0; continue; }
    const dx = o.x - s.x, dy = o.y - 14 - s.y, d = Math.hypot(dx, dy);
    if (d < 14) { hurt(o, s.dmg, src); s.life = 0; } else { s.x += dx / d * s.v * DT; s.y += dy / d * s.v * DT; s.life = 1; }
  }
  S.shots = S.shots.filter(s => s.life > 0);
  S.u = S.u.filter(u => u.hp > 0 || u.k === 'hero');
  for (const f of S.fx) f.life -= DT;
  S.fx = S.fx.filter(f => f.life > 0);
}

// ---------- Drawing ----------
const $ = id => document.getElementById(id);
const cv = $('game'), g = cv.getContext('2d'), mini = $('map').getContext('2d');
const view = { x: 0, y: 0, s: 1, w: 0, h: 0 };
let ground, trees = [];
function paintGround() {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  ground = document.createElement('canvas'); ground.width = W; ground.height = H;
  const c = ground.getContext('2d');
  const band = (w, off = 0) => { c.beginPath(); for (let x = -40; x <= W + 40; x += 20) c.lineTo(x, laneY(x) - w + off); for (let x = W + 40; x >= -40; x -= 20) c.lineTo(x, laneY(x) + w + off); c.closePath(); };
  c.fillStyle = '#54752f'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#3f5a24'; band(HALF + 14, 8); c.fill();
  c.fillStyle = '#86a845'; band(HALF); c.fill();
  c.save(); c.clip();
  for (let i = 0; i < 900; i++) { const x = rnd() * W, y = rnd() * H; c.fillStyle = i % 3 ? '#789a3c' : '#9abb55'; c.beginPath(); c.ellipse(x, y, 5 + rnd() * 16, 2 + rnd() * 5, 0, 0, 7); c.fill(); }
  c.restore();
  c.fillStyle = '#c69a58'; band(92, 5); c.fill();
  c.fillStyle = '#ecca8c'; band(88); c.fill();
  for (let i = 0; i < 420; i++) { const x = rnd() * W; c.fillStyle = i % 2 ? '#dcb673' : '#f6dda8'; c.beginPath(); c.ellipse(x, laneY(x) + (rnd() - 0.5) * 160, 4 + rnd() * 12, 2 + rnd() * 4, 0, 0, 7); c.fill(); }
  // River and stone ford
  const river = (w, off) => { c.beginPath(); for (let y = 0; y <= H; y += 20) c.lineTo(W / 2 + 34 * Math.sin(y / 120) - w + off, y); for (let y = H; y >= 0; y -= 20) c.lineTo(W / 2 + 34 * Math.sin(y / 120) + w + off, y); c.closePath(); };
  c.fillStyle = '#c69a58'; river(92, 0); c.fill();
  const wg = c.createLinearGradient(W / 2 - 90, 0, W / 2 + 90, 0); wg.addColorStop(0, '#2b98a3'); wg.addColorStop(1, '#4fc0bd');
  c.fillStyle = wg; river(76, 0); c.fill();
  c.strokeStyle = '#b8ece2'; c.lineWidth = 3; c.lineCap = 'round';
  for (let i = 0; i < 50; i++) { const y = rnd() * H, x = W / 2 + 34 * Math.sin(y / 120) + (rnd() - 0.5) * 110; c.beginPath(); c.moveTo(x - 10, y); c.quadraticCurveTo(x, y - 5, x + 12, y); c.stroke(); }
  for (let i = 0; i < 30; i++) { const x = W / 2 - 70 + (i % 5) * 34 + rnd() * 8, y = laneY(W / 2) - 80 + (i / 5 | 0) * 31 + rnd() * 8; c.fillStyle = '#6f7d78'; c.beginPath(); c.ellipse(x + 2, y + 5, 16, 12, 0, 0, 7); c.fill(); c.fillStyle = '#c3cbbf'; c.beginPath(); c.ellipse(x, y, 16, 11, 0, 0, 7); c.fill(); }
  // Bases
  for (const t of [0, 1]) { const x = t ? W - 190 : 190, y = laneY(x); c.fillStyle = '#8c8a7a'; c.beginPath(); c.ellipse(x, y + 8, 150, 125, 0, 0, 7); c.fill(); c.fillStyle = '#cfc9b2'; c.beginPath(); c.ellipse(x, y, 150, 125, 0, 0, 7); c.fill(); c.strokeStyle = COL[t]; c.lineWidth = 8; c.beginPath(); c.ellipse(x, y, 122, 99, 0, 0, 7); c.stroke(); }
  trees = [];
  for (let i = 0; i < 420; i++) {
    const x = rnd() * W, y = rnd() * (H + 60), off = Math.abs(y - laneY(x));
    if (off < HALF + 46 || Math.abs(x - W / 2) < 130) continue;
    trees.push({ x, y, r: 34 + rnd() * 26, c: rnd() < 0.14 ? ['#b8791f', '#e0a637'] : rnd() < 0.5 ? ['#2c5a2c', '#4c8a3b'] : ['#34662a', '#62993c'] });
  }
  trees.sort((a, b) => a.y - b.y);
  c.fillStyle = '#2f471b88'; for (const t of trees) { c.beginPath(); c.ellipse(t.x + 14, t.y + 4, t.r * 1.05, t.r * 0.45, 0, 0, 7); c.fill(); }
  for (const t of trees) {
    c.fillStyle = '#5b3d22'; c.fillRect(t.x - 5, t.y - 20, 10, 22);
    c.fillStyle = t.c[0]; blob(c, t.x, t.y - t.r * 0.9, t.r); c.fillStyle = t.c[1]; blob(c, t.x - t.r * 0.18, t.y - t.r * 1.08, t.r * 0.72);
  }
}
function blob(c, x, y, r) { c.beginPath(); c.arc(x, y - r * 0.3, r * 0.7, 0, 7); c.arc(x - r * 0.5, y + r * 0.2, r * 0.52, 0, 7); c.arc(x + r * 0.5, y + r * 0.2, r * 0.52, 0, 7); c.fill(); }
const oval = (x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
const poly = (c, ...p) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };

function drawHero(u) {
  const c = u.hit > 0 ? '#fff' : COL[u.t], d = DARK[u.t], bob = Math.abs(Math.sin(u.walk / 16)) * 4, s = u.swing > 0 ? 14 : 0;
  g.save(); g.translate(u.x, u.y); oval(8, 4, 28, 11, '#1d2a1866');
  if (u.t === 0) { g.strokeStyle = '#ffffffcc'; g.lineWidth = 3; g.beginPath(); g.ellipse(0, 2, 32, 15, 0, 0, 7); g.stroke(); }
  g.scale(u.dx, 1); g.translate(0, -bob);
  poly('#3b2a1c', -9, 4, -3, 4, -2, -14, -10, -14); poly('#3b2a1c', 4, 4, 11, 4, 9, -14, 2, -14);
  g.fillStyle = d; g.beginPath(); g.moveTo(-6, -50); g.quadraticCurveTo(-34, -26, -28, -2); g.quadraticCurveTo(-14, -8, 2, -6); g.closePath(); g.fill();
  g.fillStyle = c; g.beginPath(); g.moveTo(-10, -48); g.quadraticCurveTo(-17, -22, -14, -8); g.lineTo(15, -8); g.quadraticCurveTo(17, -28, 9, -48); g.closePath(); g.fill();
  g.fillStyle = '#f2c14a'; g.fillRect(-14, -21, 29, 5);
  oval(1, -58, 14, 14, u.t ? '#c9bfae' : '#e9b98d');
  if (u.t) { poly('#f0e4c4', -10, -66, -24, -86, -2, -71); poly('#f0e4c4', 8, -68, 24, -86, 14, -62); poly(d, -14, -58, -11, -72, 12, -72, 15, -60); g.fillStyle = '#ffdf5a'; g.fillRect(4, -59, 8, 4); }
  else { g.fillStyle = c; g.beginPath(); g.moveTo(-16, -48); g.quadraticCurveTo(-22, -80, 4, -76); g.quadraticCurveTo(14, -73, 12, -64); g.quadraticCurveTo(-4, -66, -4, -46); g.closePath(); g.fill(); poly('#fff', -12, -72, -30, -86, -18, -62); g.fillStyle = '#2a1b12'; g.fillRect(7, -59, 3, 5); }
  g.translate(18 + s, -28); g.fillStyle = '#6b4626'; g.fillRect(-2.5, -34, 5, 62);
  if (u.t) { g.fillStyle = '#cdd3cf'; g.beginPath(); g.moveTo(0, -36); g.quadraticCurveTo(26, -34, 20, -8); g.quadraticCurveTo(12, -18, 0, -16); g.fill(); }
  else { poly('#e9eef0', 0, -58, 9, -40, 0, -30, -9, -40); poly('#a9b6bb', 0, -58, 9, -40, 0, -30); }
  oval(0, 0, 6, 6, u.t ? '#c9bfae' : '#e9b98d');
  g.restore();
  if (u.sh > 0) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.fillStyle = PALE[u.t] + '55'; g.beginPath(); g.ellipse(u.x, u.y - 32, 40, 50, 0, 0, 7); g.fill(); g.stroke(); }
  if (u.recall > 0) { g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.ellipse(u.x, u.y, 46, 22, 0, -1.57, -1.57 + 6.28 * (1 - u.recall / 3.5)); g.stroke(); }
}
function drawMinion(u) {
  const c = u.hit > 0 ? '#fff' : COL[u.t], bob = Math.abs(Math.sin(u.walk / 9)) * 3, s = u.swing > 0 ? 7 : 0;
  g.save(); g.translate(u.x, u.y); oval(5, 3, 16, 7, '#1d2a1866'); g.scale(u.dx, 1); g.translate(0, -bob);
  g.fillStyle = c; g.beginPath(); g.moveTo(-13, 2); g.quadraticCurveTo(-13, -34, 2, -38); g.quadraticCurveTo(15, -30, 13, 2); g.closePath(); g.fill();
  oval(4, -22, 8, 8, '#2a1b12'); g.fillStyle = '#ffe98a'; g.fillRect(3, -25, 3, 4); g.fillRect(8, -25, 3, 4);
  if (u.rng < 60) { oval(13 + s, -10, 7, 11, DARK[u.t]); oval(12 + s, -11, 4, 7, PALE[u.t]); }
  else { g.fillStyle = '#6b4626'; g.fillRect(13, -34, 4, 36); oval(15, -37, 6 + s / 3, 6 + s / 3, PALE[u.t]); }
  g.restore();
}
function drawTower(u) {
  g.save(); g.translate(u.x, u.y); oval(22, 8, 56, 20, '#1d2a1866');
  oval(0, 4, 48, 22, '#8c8a7a'); oval(0, -4, 48, 22, '#cfc9b2');
  poly('#ddd7c0', -30, -4, -20, -84, 0, -84, 0, 8); poly('#a39f8b', 30, -4, 20, -84, 0, -84, 0, 8);
  poly(COL[u.t], -25, -44, -23, -60, 0, -56, 0, -38); poly(DARK[u.t], 25, -44, 23, -60, 0, -56, 0, -38);
  poly('#eee8d2', -28, -82, -28, -94, 28, -94, 28, -82); poly('#a39f8b', 0, -82, 0, -94, 28, -94, 28, -82);
  const y = -112 + Math.sin(S.t * 2) * 3, c = u.hit > 0 ? '#fff' : COL[u.t];
  poly(PALE[u.t], 0, y - 26, -14, y, 0, y + 18); poly(c, 0, y - 26, 14, y, 0, y + 18);
  if (shielded(u)) { g.strokeStyle = '#ffffffaa'; g.lineWidth = 3; g.setLineDash([8, 8]); g.beginPath(); g.ellipse(0, 0, 58, 28, 0, 0, 7); g.stroke(); }
  g.restore();
}
function drawCore(u) {
  g.save(); g.translate(u.x, u.y); oval(20, 10, 70, 28, '#1d2a1866'); oval(0, 6, 62, 30, '#8c8a7a'); oval(0, -4, 62, 30, '#eee8d2');
  const y = -70 + Math.sin(S.t * 1.6) * 5, c = u.hit > 0 ? '#fff' : COL[u.t];
  poly(PALE[u.t], 0, y - 62, -34, y - 8, 0, y + 6); poly(c, 0, y - 62, 34, y - 8, 0, y + 6); poly(c, -34, y - 8, 0, y + 6, 0, y + 54); poly(DARK[u.t], 34, y - 8, 0, y + 6, 0, y + 54);
  if (shielded(u)) { g.strokeStyle = '#ffffffaa'; g.lineWidth = 3; g.setLineDash([8, 8]); g.beginPath(); g.ellipse(0, 0, 78, 38, 0, 0, 7); g.stroke(); }
  g.restore();
}
const TALL = { hero: 100, min: 52, tow: 155, core: 150 };
function lifeBar(u) {
  if (u.k === 'min' && u.hp >= u.mh) return;
  const w = { hero: 76, min: 32, tow: 92, core: 120 }[u.k], h = u.k === 'min' ? 6 : 10, x = u.x - w / 2, y = u.y - TALL[u.k];
  g.fillStyle = '#1d2a18'; g.fillRect(x - 2, y - 2, w + 4, h + 4);
  g.fillStyle = u.k === 'hero' && u.t === 0 ? '#5fbf3a' : COL[u.t]; g.fillRect(x, y, w * clamp(u.hp / u.mh, 0, 1), h);
  if (u.sh > 0) { g.fillStyle = '#fff'; g.fillRect(x, y, w * clamp(u.sh / u.mh, 0, 1), 4); }
  if (u.k === 'hero') { g.font = '700 18px Grenze,Georgia,serif'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#1d2a18'; g.fillStyle = '#fff'; const s = NAMES[u.t] + ' ' + u.lvl; g.strokeText(s, u.x, y - 7); g.fillText(s, u.x, y - 7); }
}
function draw() {
  const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const s = view.s = clamp(Math.sqrt(w * h) / 1000, 0.55, 1.4); view.w = w / s; view.h = h / s;
  const me = hero(0), fit = (c, v, m) => v >= m ? (m - v) / 2 : clamp(c - v / 2, 0, m - v);
  const f = S.mode === 'demo' ? S.u.filter(u => u.k === 'min' && u.t === 0).sort((a, b) => b.x - a.x)[0] || { x: 1060, y: H / 2 } : me;
  const tx = fit(f.x, view.w, W), ty = fit(f.y - 20 + (S.mode === 'play' ? 50 / s : 0), view.h, H);
  const e = Math.abs(tx - view.x) > 1200 ? 1 : 0.12; view.x += (tx - view.x) * e; view.y += (ty - view.y) * e;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#54752f'; g.fillRect(0, 0, w, h);
  g.setTransform(dpr * s, 0, 0, dpr * s, -view.x * s * dpr, -view.y * s * dpr);
  g.drawImage(ground, 0, 0);
  if (input.order && !input.order.id && S.mode === 'play') { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.ellipse(input.order.x, input.order.y, 14, 7, 0, 0, 7); g.stroke(); }
  for (const u of S.u) if (u.k === 'tow' && !shielded(u) && alive(me) && u.t === 1 && dist(u, me) < 520) {
    g.lineWidth = 4; g.strokeStyle = u.aim === me.id ? '#fff' : COL[1]; g.fillStyle = COL[1] + '1c'; g.beginPath(); g.arc(u.x, u.y, u.rng, 0, 7); g.fill(); g.stroke();
  }
  for (const f of S.fx) if (f.k === 'quake') {
    const p = 1 - f.life / f.max; g.globalAlpha = 1 - p; g.fillStyle = PALE[f.c]; g.strokeStyle = COL[f.c]; g.lineWidth = 10;
    g.beginPath(); g.arc(f.x, f.y, f.r * (0.4 + 0.6 * Math.sqrt(p)), 0, 7); g.fill(); g.stroke();
    for (let i = 0; i < 9; i++) { const a = i * 0.7, r = f.r * 0.9; g.strokeStyle = '#5b3d22'; g.lineWidth = 6; g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x + Math.cos(a) * r * 0.5, f.y + Math.sin(a + 0.15) * r * 0.5); g.lineTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r); g.stroke(); }
    g.globalAlpha = 1;
  }
  const D = { hero: drawHero, min: drawMinion, tow: drawTower, core: drawCore }, vis = S.u.filter(alive).sort((a, b) => a.y - b.y);
  for (const u of vis) D[u.k](u);
  for (const s of S.shots) {
    if (s.k === 'lance') { g.save(); g.translate(s.x, s.y - 18); g.rotate(Math.atan2(s.vy, s.vx)); poly(COL[s.t], -90, 0, 0, -13, 34, 0, 0, 13); poly('#fff', -60, 0, 0, -6, 28, 0, 0, 6); g.restore(); }
    else { const r = s.k === 'tow' ? 12 : s.k === 'hero' ? 8 : 6; oval(s.x, s.y, r, r, COL[s.t]); oval(s.x - 1, s.y - 1, r * 0.55, r * 0.55, '#fff'); }
  }
  for (const u of vis) lifeBar(u);
  for (const f of S.fx) {
    const p = 1 - f.life / f.max; g.globalAlpha = 1 - p * p;
    if (f.k === 'num') { g.font = '800 24px Grenze,Georgia,serif'; g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = '#1d2a18'; g.fillStyle = f.c ? '#ffb39c' : '#fff'; g.strokeText(f.v, f.x, f.y - p * 34); g.fillText(f.v, f.x, f.y - p * 34); }
    if (f.k === 'puff') for (let i = 0; i < 7; i++) oval(f.x + Math.cos(i * 0.9) * f.r * p, f.y - 14 + Math.sin(i * 0.9) * f.r * p * 0.7, 11 * (1 - p) + 2, 11 * (1 - p) + 2, i % 2 ? '#fff' : PALE[f.c]);
    if (f.k === 'ring') { g.strokeStyle = '#ffe07a'; g.lineWidth = 7; g.beginPath(); g.ellipse(f.x, f.y, f.r * p + 10, (f.r * p + 10) * 0.55, 0, 0, 7); g.stroke(); }
  }
  g.globalAlpha = 1;
  if (stick) { g.setTransform(dpr, 0, 0, dpr, 0, 0); oval(stick.x, stick.y, 56, 56, '#1d2a1866'); oval(stick.x + input.dx * 40, stick.y + input.dy * 40, 26, 26, '#f3dcaa'); }
  // Minimap
  const k = 300 / W; mini.drawImage(ground, 0, 0, 300, 130);
  for (const u of vis) { const r = { hero: 9, min: 4, tow: 8, core: 12 }[u.k]; mini.fillStyle = u.k === 'hero' ? '#fff' : DARK[u.t]; mini.beginPath(); mini.arc(u.x * k, u.y * k, r + 2, 0, 7); mini.fill(); mini.fillStyle = COL[u.t]; mini.beginPath(); mini.arc(u.x * k, u.y * k, r, 0, 7); mini.fill(); }
}

// ---------- Interface ----------
const KEYS = [['a', 'Attack', 'hold A'], ['q', SKILLS.q.name, 'Q'], ['w', SKILLS.w.name, 'W'], ['e', SKILLS.e.name, 'E'], ['r', SKILLS.r.name, 'R'], ['b', 'Base', 'B']];
$('keys').innerHTML = KEYS.map(([k, n, t]) => `<button id="k-${k}">${n}<small>${t}</small><i></i><em></em></button>`).join('');
let paused = false, stick = null, shown = '';
const text = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; };
function hud() {
  const h = hero(0);
  text('blue', S.kills[0]); text('red', S.kills[1]); text('clock', (S.t / 60 | 0) + ':' + String(S.t % 60 | 0).padStart(2, '0'));
  text('lvl', h.lvl); text('hpt', alive(h) ? Math.ceil(h.hp) + ' / ' + h.mh : 'Back in ' + Math.ceil(h.dead));
  $('hp').style.transform = `scaleX(${clamp(h.hp / h.mh, 0, 1)})`; $('xp').style.transform = `scaleX(${h.lvl >= 10 ? 1 : h.xp / need(h.lvl)})`;
  text('note', S.noteT > 0 && S.mode === 'play' ? S.note : '');
  for (const k in SKILLS) {
    const b = $('k-' + k), lock = h.lvl < SKILLS[k].lvl;
    b.children[1].style.transform = `scaleY(${lock ? 1 : h.s[k] / SKILLS[k].cd})`;
    const s = lock ? 'Lv ' + SKILLS[k].lvl : h.s[k] > 0 ? Math.ceil(h.s[k]) : ''; if (b.children[2].textContent !== String(s)) b.children[2].textContent = s;
  }
  const m = S.win >= 0 && S.mode === 'play' ? 'end' : S.mode === 'demo' ? 'start' : paused ? 'pause' : '';
  if (m !== shown) {
    shown = m; $('menu').hidden = !m; $('hud').hidden = $('top').hidden = false;
    $('hud').style.visibility = $('top').style.visibility = m === 'start' ? 'hidden' : 'visible';
    if (m === 'end') { text('title', S.win ? 'Defeat' : 'Victory'); text('msg', (S.win ? 'The blue core is destroyed.' : 'The red core is destroyed.') + ' Time ' + $('clock').textContent + '.'); text('play', 'Play again'); }
    if (m === 'pause') { text('title', 'Paused'); text('msg', 'Break both red towers, then destroy the red core.'); text('play', 'Continue'); }
  }
}
function clearInput() { Object.assign(input, { dx: 0, dy: 0, order: null, atk: false, keys: {} }); stick = null; }
$('play').onclick = () => { if (shown !== 'pause') { newGame('play'); say('Minions are coming'); } paused = false; clearInput(); $('play').blur(); };
$('pause').onclick = () => { paused = !paused; clearInput(); $('pause').blur(); };
for (const [k] of KEYS) {
  const b = $('k-' + k);
  b.addEventListener('pointerdown', e => { e.preventDefault(); if (e.pointerType !== 'mouse') input.mouse = false; if (k === 'a') input.atk = true; else useSkill(k); });
  if (k === 'a') for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => input.atk = false);
  b.addEventListener('click', e => { if (e.detail === 0 && k !== 'a') useSkill(k); }); // keyboard activation
}
function order(e, fresh) {
  input.mouse = true; input.mx = e.clientX; input.my = e.clientY;
  const x = e.clientX / view.s + view.x, y = e.clientY / view.s + view.y;
  if (fresh) {
    const o = S.u.filter(u => u.t === 1 && alive(u) && !shielded(u) && Math.abs(u.x - x) < u.r + 14 && y < u.y + 18 && y > u.y - TALL[u.k]).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    if (o) { input.order = { id: o.id }; return; }
  }
  input.order = { x, y };
}
let holding = false;
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); if (S.mode !== 'play' || paused) return;
  if (e.pointerType === 'mouse') { holding = true; order(e, true); cv.setPointerCapture(e.pointerId); }
  else if (!stick) { input.mouse = false; stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); }
});
cv.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { input.mouse = true; input.mx = e.clientX; input.my = e.clientY; if (holding && !(input.order && input.order.id)) order(e, false); }
  else if (stick && stick.id === e.pointerId) {
    const dx = e.clientX - stick.x, dy = e.clientY - stick.y, d = Math.hypot(dx, dy), n = d < 8 ? 0 : 1 / Math.max(d, 40);
    input.dx = dx * n; input.dy = dy * n;
  }
});
const lift = e => { if (e.pointerType === 'mouse') holding = false; else if (stick && stick.id === e.pointerId) { stick = null; input.dx = input.dy = 0; } };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k.startsWith('arrow')) { e.preventDefault(); input.keys[k] = true; }
  if (e.repeat) return;
  if (k === 'a') input.atk = true;
  if ('qwerb'.includes(k) && k !== 't') useSkill(k);
  if ((k === 'escape' || k === 'p') && S.mode === 'play' && S.win < 0) $('pause').click();
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); input.keys[k] = false; if (k === 'a') input.atk = false; });
addEventListener('blur', () => { holding = false; clearInput(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'play') paused = true; });

let last = 0, acc = 0;
function frame(now) {
  acc = Math.min(0.1, acc + (now - last) / 1000); last = now;
  while (acc >= DT) { acc -= DT; if (!paused && S.win < 0) step(); }
  if (S.mode === 'demo' && S.win >= 0) newGame('demo');
  draw(); hud(); requestAnimationFrame(frame);
}
function start(saved) {
  if (saved && saved.S) { S = saved.S; paused = S.mode === 'play'; }
  else { newGame('demo'); for (let i = 0; i < 60 * 19; i++) step(); } // Show a battle behind the menu.
  paintGround(); requestAnimationFrame(t => { last = t; frame(t); });
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ S }));
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
