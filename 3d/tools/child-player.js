// Runs inside the page. A clumsy child at the keyboard: presses real keys (KeyboardEvent on window), sees only what the
// camera shows, reacts late, over- and undershoots, forgets to look round, mashes the hit button.
// The game is stepped by hand, much faster than real time, through the same poll → fixed → frame as in play.
(() => {
  const app = window.__game.app, engine = app.engine, V3 = app.engine.views[0].camera.position.constructor;
  let seed = 1; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / 0.707; }, between = (a, b) => a + (b - a) * rnd();
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /** One pair of hands. `map` says which keys they use. */
  class Hands {
    constructor(map) { this.map = map; this.down = new Set(); this.timed = new Map(); this.t = 0; }
    hold(name, on) { const c = this.map[name]; if (!c || on === this.down.has(c)) return; if (on) this.down.add(c); else this.down.delete(c); window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: c, bubbles: true })); }
    tap(name, s) { if (this.timed.has(name)) return; this.hold(name, true); this.timed.set(name, this.t + s); }
    tick(dt) { this.t += dt; for (const [n, end] of this.timed) if (this.t >= end) { this.hold(n, false); this.timed.delete(n); } }
    /** Eight directions is all a keyboard has. a = angle to the left of the camera's forward. */
    steer(dx, dz, yaw) { if (Math.hypot(dx, dz) < 1e-3) return this.stop(); const k = Math.round(wrap(Math.atan2(dx, dz) - yaw) / (Math.PI / 4)); this.hold('up', Math.abs(k) <= 1); this.hold('down', Math.abs(k) >= 3); this.hold('left', k >= 1 && k <= 3); this.hold('right', k <= -1 && k >= -3); }
    stop() { for (const n of ['up', 'down', 'left', 'right']) this.hold(n, false); }
    free() { this.stop(); for (const n of this.timed.keys()) this.hold(n, false); this.timed.clear(); }
  }
  const SOLO = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', dash: 'ShiftLeft', attack: 'KeyF', block: 'KeyQ', item: 'KeyR' };
  const RIGHT = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', jump: 'KeyM', dash: 'ShiftRight', attack: 'Enter', block: 'Slash', item: 'KeyI' };
  const LEFT = { ...SOLO };
  const step = (n = 1) => { for (let i = 0; i < n; i++) { const h = engine.hooks; h.poll(1 / 60); h.fixed(1 / 60); engine.time += 1 / 60; h.frame(1 / 60, 1); } };
  const picture = async (label) => { for (let i = 0; i < 3; i++) engine.post.render(engine.scene, engine.views, 0.5); await new Promise((ok) => setTimeout(ok, 40)); await window.__snap(label); };
  const _a = new V3(), _b = new V3(), _p = new V3();
  /** Is the point in the picture and not behind a wall? */
  const sees = (cam, phys, p, up = 0.6) => { cam.updateMatrixWorld(); _a.copy(p); _a.y += up; _b.copy(_a).project(cam); const inside = _b.z < 1 && Math.abs(_b.x) < 0.97 && Math.abs(_b.y) < 0.97; if (!inside) return { ok: false, why: _b.z >= 1 ? 'behind' : _b.y < -0.97 ? 'below' : _b.y > 0.97 ? 'above' : 'side' }; _b.copy(_a).sub(cam.position); const d = _b.length(); _b.divideScalar(d); const h = phys.cast(cam.position, _b, d - 0.5, 1); return h ? { ok: false, why: 'wall' } : { ok: true, why: '' }; };

  // ------------------------------------------------------------------------------------------------------------ tower
  async function tower({ clumsy = 0.6, mouse = false, limit = 420, seed: sd = 1, trace = false, shots = '', memory = null } = {}) {
    seed = sd * 7919 + 13; const mode = app.mode; app.ui.instant = true; while (mode.phase === 'wait') await new Promise((ok) => setTimeout(ok, 30)); engine.renderer.setAnimationLoop(null); const race = mode.race, tw = mode.tower, phys = mode.ctx.physics;
    clumsy *= Math.pow(0.94, memory?.tries ?? 0); const people = mode.people, log = [], cams = { frames: 0, hidden: 0, close: 0, unseen: 0, looks: 0 }, unseen = {}, spots = {}; let phaseGuard = 0;
    const name = (n) => { const s = tw.section(n.chunk); return `${n.chunk}:${s?.def.id ?? 'top'}#${s ? s.b.nodes.indexOf(n) : '-'}`; };
    const kids = people.map((r, i) => {
      const hands = new Hands(people.length === 2 ? (i ? RIGHT : LEFT) : SOLO), hist = [], learned = new Map(Object.entries(memory?.learned ?? {}));
      const K = { r, hands, hist, learned, link: null, node: null, pause: 1, aim: new V3(), jumped: false, airT: 0, wantDouble: 0, keyT: 0, wait: 0, cause: '', idle: 0, passed: null, last: '' };
      return K;
    });
    const on = race.on, oldB = on.burn, oldC = on.caught; const note = (r, what) => { const K = kids.find((k) => k.r === r); if (!K) return; const l = K.link, key = `${name(r.node)}>${l ? name(l.to).split('#')[1] : '?'}`; log.push({ t: +(race.time).toFixed(1), what, at: key, saw: K.saw ?? null, hz: K.hit ? `${K.hit}${K.careful ? ' though careful' : ' running blindly'}` : '', lava: +race.lava.toFixed(1), y: +r.motor.pos.y.toFixed(1) }); K.learned.set(key, (K.learned.get(key) ?? 0) + 1); K.pause = between(0.3, 0.9); K.link = null; K.passed = null; K.hit = ''; snap = `${what} ${key}`; };
    on.burn = (r) => { oldB?.(r); if (r.human) note(r, 'burn'); }; on.caught = (r) => { oldC?.(r); if (r.human) note(r, 'fall'); };
    let snap = ''; const topAt = (n, t, o) => (n.at ? n.at(t, o) : o.copy(n.p));
    function think(K, dt) {
      const { r, hands } = K, m = r.motor, cam = mode.heroes[r.i].camera, lens = cam.camera, t = race.time; hands.tick(dt); if (r.state !== 'run') { hands.free(); K.passed = null; K.node = null; if (r.state === 'fly') K.pause = Math.max(K.pause, 0.35); return; }
      K.hist.push([m.pos.x, m.pos.y, m.pos.z, m.vel.x, m.vel.z]); if (K.hist.length > 40) K.hist.shift(); const back = K.hist[Math.max(0, K.hist.length - 1 - Math.round((0.1 + clumsy * 0.12) * 60))], lead = 0.1; const px = back[0] + back[3] * lead, pz = back[2] + back[4] * lead, py = m.pos.y;
      if (m.state === 'knocked') { K.hit = 'knocked'; K.link = K.link; }
      // The camera, judged all the time: is the hero hidden, is the lens in the face?
      cams.frames++; if (cams.frames % 6 === 0) { const s = sees(lens, phys, m.pos, 1.3); if (!s.ok) { cams.hidden++; const k = name(r.node) + ' ' + s.why; spots[k] = (spots[k] ?? 0) + 1; if (trace) { const D = lens.position.clone().sub(m.pos); D.y -= 2; D.normalize(); const O = m.pos.clone(); O.y += 2; const hh = phys.sweepBall(O, D, 0.35, 10, 1), c = hh?.collider; log.push(`BEHIND ${hh ? hh.dist.toFixed(1) : '-'} ${c ? JSON.stringify([c.translation(), c.halfExtents?.() ?? c.shapeType()]) : ''} hero ${m.pos.toArray().map((v) => v.toFixed(1))}`); } if (trace) log.push(`HIDDEN ${k} dist ${cam.dist.toFixed(1)} pitch ${cam.pitch.toFixed(2)} grounded ${m.grounded} ${m.state} vy ${m.vel.y.toFixed(0)} hero-at ${(m.pos.y - cam.at.y).toFixed(1)} lens ${lens.position.clone().sub(m.pos).toArray().map((v) => v.toFixed(1))}`); if (spots[k] === 3) snap = `hidden ${k}`; } if (lens.position.distanceTo(m.pos) < 4) cams.close++; }
      if (m.grounded && (r.node !== K.node)) { K.node = r.node; K.link = null; K.passed = null; K.hit = ''; K.idle = 0; K.pause = r.node.crumble || r.node.there ? between(0.05, 0.2 + clumsy * 0.3) : between(0.1, 0.35 + clumsy * 0.6); K.edge = 0.85 + gauss() * (0.25 + clumsy * 0.45); K.air = 0; }
      K.idle += dt;
      if (r.jet > 0 && !hands.timed.has('jump')) hands.hold('jump', rnd() < 0.97);
      // Mashing the hit button when somebody is near.
      if (rnd() < dt * 1.2) for (const o of race.runners) if (o !== r && o.state === 'run' && o.motor.pos.distanceToSquared(m.pos) < 7) { hands.tap('attack', 0.09); break; }
      if (m.grounded) ground(K, m, lens, cam, px, py, pz, t, dt); else air(K, m, lens, cam, px, py, pz, t, dt);
    }
    function choose(K, t) { const n = K.r.node; let best = 1e9, pick = null; for (const l of n.links) { if (l.brave > 0.35) continue; const c = l.cost + l.to.left + between(0, 0.8) + (K.learned.get(`${name(n)}>${name(l.to).split('#')[1]}`) ?? 0) * 0.4; if (c < best) { best = c; pick = l; } } return pick; }
    function ground(K, m, lens, cam, px, py, pz, t, dt) {
      const { r, hands } = K, n = r.node; K.air = 0; K.dbl = 0; K.dash = 0;
      if (n === tw.goal || n.links.length === 0) { topAt(tw.goal, t, _p); hands.steer(_p.x - px, _p.z - pz, cam.yaw); if (Math.hypot(_p.x - px, _p.z - pz) > 3 && rnd() < dt * 2) hands.tap('jump', 0.3); return; }
      if ((K.pause -= dt) > 0) { hands.stop(); return; }
      if (!K.link) {
        K.link = choose(K, t); if (!K.link) return; topAt(K.link.to, t, _p); const s = sees(lens, phys, _p); K.saw = s.ok ? 'yes' : s.why; cams.looks++;
        if (!s.ok) { cams.unseen++; const k = `${name(n)}>${name(K.link.to).split('#')[1]} ${s.why}`; unseen[k] = (unseen[k] ?? 0) + 1; snap = `unseen ${k}`; K.pause = between(0.4, 1); K.blind = (K.blind ?? 0) + 1; if (mouse && rnd() < 0.7) K.look = 0.5; if (K.blind < 3) { K.link = null; return; } K.off = gauss() * 0.35; } else K.off = 0; K.blind = 0;
        K.err = [gauss() * (0.2 + clumsy * 0.45), gauss() * (0.2 + clumsy * 0.45)]; K.short = rnd() < 0.08 + clumsy * 0.14;
      }
      const l = K.link, b = l.to; topAt(b, t, _p); if (l.via) _p.copy(l.via); let dx = _p.x + K.err[0] - px, dz = _p.z + K.err[1] - pz; if (K.off) { const c = Math.cos(K.off), s = Math.sin(K.off), x = dx * c - dz * s; dz = dx * s + dz * c; dx = x; } const d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
      // Beams and boulders: jump when they are nearly here, sooner or later than right.
      let soon = 99; for (const h of l.hazards) if (h.arm) soon = Math.min(soon, h.arm(t, m.pos.x, m.pos.z)); for (const q of n.links) for (const h of q.hazards) if (h.arm) soon = Math.min(soon, h.arm(t, m.pos.x, m.pos.z)); if (soon > 0.7) K.hopAt = 0.3 + gauss() * (0.05 + clumsy * 0.12); else if (soon < K.hopAt) { hands.tap('jump', 0.25); K.hopAt = -1; }
      // Something that swings: wait for the gap, or just run.
      if (l.kind !== 'pad') for (const h of l.hazards) { if (h.hop || h.arm || K.passed?.has(h)) continue; const s = (h.p.x - m.pos.x) * ux + (h.p.z - m.pos.z) * uz; if (s < -h.r * 0.4 || s > h.r + 1.6) continue; if (K.seen !== h) { K.seen = h; const k = `${name(n)}>${name(b).split('#')[1]}`; K.careful = rnd() < 0.68 - clumsy * 0.25 + (K.learned.get(k) ?? 0) * 0.3; K.wasBad = false; K.waited = 0; } if (!K.careful) { (K.passed ??= new Set()).add(h); continue; } const lag = 0.25 + clumsy * 0.15, bad = !h.clear(Math.max(0, t - lag)); K.waited += dt; if (bad) K.wasBad = true; if (!bad && (K.wasBad || K.waited > 1.5) || K.waited > 7) { (K.passed ??= new Set()).add(h); continue; } hands.stop(); return; }
      const T = topAt(b, t, new V3()), dy = T.y - m.pos.y, ex = Math.max(0, Math.abs(T.x - m.pos.x) - b.hx), ez = Math.max(0, Math.abs(T.z - m.pos.z) - b.hz), gap = Math.hypot(ex, ez);
      if (l.kind === 'pad' || l.kind === 'cannon' || l.kind === 'wind') { hands.steer(dx, dz, cam.yaw); if ((l.kind !== 'pad' && d < 4.5 && l.kind === 'wind') && rnd() < dt * 5) hands.tap('jump', 0.3); if (l.via && l.via.y - m.pos.y > 0.6 && d < 3.4) hands.tap('jump', 0.3); return; }
      // How much floor is left in front of the feet?
      const f = topAt(n, t, new V3()), left = Math.min(ux > 0.05 ? (f.x + n.hx - m.pos.x) / ux : ux < -0.05 ? (f.x - n.hx - m.pos.x) / ux : 99, uz > 0.05 ? (f.z + n.hz - m.pos.z) / uz : uz < -0.05 ? (f.z - n.hz - m.pos.z) / uz : 99);
      const moving = b.at || b.there || l.wait || b.crumble; if (moving && left < 1.6 + clumsy) { const lag = Math.max(0, t - 0.25 - clumsy * 0.12); topAt(b, lag, _b); const g2 = Math.hypot(Math.max(0, Math.abs(_b.x - m.pos.x) - b.hx), Math.max(0, Math.abs(_b.z - m.pos.z) - b.hz)), h2 = _b.y - m.pos.y, up = (!b.there || b.there(lag)) && (!l.wait || l.wait(lag)) && (!b.crumble || b.crumble.state === 'solid'); if (!(up && g2 < 5.2 + gauss() * 0.3 && h2 < 4 && h2 > -5) && K.idle < 12) { hands.stop(); return; } }
      if (l.kind === 'walk' && dy < 0.7) { hands.steer(dx, dz, cam.yaw); return; }
      hands.steer(dx, dz, cam.yaw);
      if (left < K.edge || (gap < 1.6 && dy > 0.7) || (dy > 0.7 && gap < 2.6 && rnd() < dt * 6)) { hands.tap('jump', K.short ? between(0.06, 0.12) : between(0.2, 0.42)); K.gap0 = gap; K.dy0 = dy; }
    }
    function air(K, m, lens, cam, px, py, pz, t, dt) {
      const { r, hands } = K; K.air = (K.air ?? 0) + dt; if (r.node !== K.node && m.vel.y > 0) { K.node = r.node; K.link = null; K.passed = null; K.hit = ''; K.dbl = 0; K.air = 0; K.react = between(0.12, 0.2 + clumsy * 0.2); } if (!K.link && K.react > 0 && (K.react -= dt) <= 0) { K.link = choose(K, t); K.err = [gauss() * (0.2 + clumsy * 0.45), gauss() * (0.2 + clumsy * 0.45)]; if (K.link) { topAt(K.link.to, t, _p); const s = sees(lens, phys, _p); K.saw = s.ok ? 'yes' : s.why; } } const l = K.link; if (!l) { if (K.air > 0.3 && m.vel.y < -6 && !K.dbl && rnd() < dt * 5) { K.dbl = 1; hands.tap('jump', 0.3); topAt(r.node, t, _p); hands.steer(_p.x - px, _p.z - pz, cam.yaw); } return; }
      const b = l.to, near = topAt(b, t + (b.at ? 0.12 : 0), new V3()); if (l.via && l.kind !== 'jump' && Math.abs(m.vel.y) < 9 && m.pos.y < near.y - 2) near.copy(l.via); const dx = near.x + K.err[0] - px, dz = near.z + K.err[1] - pz, d = Math.hypot(dx, dz);
      const slow = Math.min(b.hx, b.hz) * 0.45 + 0.15; if (d > slow) hands.steer(dx, dz, cam.yaw); else hands.stop();
      const ex = Math.max(0, Math.abs(near.x - m.pos.x) - b.hx), ez = Math.max(0, Math.abs(near.z - m.pos.z) - b.hz), gap = Math.hypot(ex, ez), dy = near.y - m.pos.y, vy = m.vel.y;
      if (K.air > 0.1 && !K.dbl && !hands.timed.has('jump')) { const falls = vy < 0 ? (-vy + 0) : 0, time = dy > 0 && vy <= 0 ? 0 : (vy > 0 ? vy / 31 : 0) + Math.sqrt(Math.max(0, 2 * ((vy > 0 ? vy * vy / 62 : 0) - dy) / 41)), short = gap > time * 8.6 + 0.2 || (dy > -0.1 && vy < 1); if (short && vy < 3 + gauss() * 1.5 && gap + Math.max(0, dy) > 0.3) { if (K.late === undefined) K.late = Math.max(0, 0.05 + gauss() * (0.05 + clumsy * 0.09)); if ((K.late -= dt) <= 0) { K.late = undefined; K.dbl = 1; if (rnd() > 0.02 + clumsy * 0.06) hands.tap('jump', between(0.15, 0.4)); } } else if (rnd() < dt * 0.25 * clumsy) { K.dbl = 1; hands.tap('jump', 0.2); } void falls; }
      else if (K.dbl && !K.dash && vy < -3 && gap > 1.2 && dy > -4) { K.dash = 1; if (rnd() < 0.35 - clumsy * 0.2) hands.tap('dash', 0.08); }
    }
    while (mode.phase !== 'race' && phaseGuard++ < 1200) step(); const t0 = race.time;
    while (race.time - t0 < limit && people.some((p) => p.active)) { for (const K of kids) think(K, 1 / 60); step(); if (snap) { if (shots && window.__snap && new RegExp(shots).test(snap)) await picture(snap); snap = ''; } if (trace && Math.round(race.time * 60) % 30 === 0) { const K = kids[0], p = K.r.motor.pos; log.push(`${race.time.toFixed(1)} ${name(K.r.node)} -> ${K.link ? name(K.link.to) : '-'} ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} ${K.r.state} ${[...K.hands.down].join('+')}`); } }
    for (const K of kids) K.hands.free(); const r = people[0]; for (let i = 0; i < 1500 && !mode.finished; i++) step();
    return { won: people.some((p) => p.state === 'home'), memory: { tries: (memory?.tries ?? 0) + 1, learned: Object.fromEntries(kids[0].learned) }, seconds: +(((r.finishedAt || race.time) - t0)).toFixed(1), people: people.map((p) => ({ state: p.state, hearts: p.hearts, burns: p.burns, falls: p.falls, place: p.place, coins: p.coins, top: Math.round(p.highest) })), height: tw.height, crystals: race.crystals.filter((c) => c.got).length, deaths: log, cams: { hidden: +(cams.hidden * 600 / cams.frames).toFixed(1), close: +(cams.close * 600 / cams.frames).toFixed(1), unseen: `${cams.unseen}/${cams.looks}` }, unseen, spots };
  }
  window.__child = { tower, step, Hands, sees, rnd, gauss, between, wrap, clamp, SOLO, LEFT, RIGHT, setSeed: (s) => { seed = s; }, V3 };
})();
