// Something to do while the R1 wakes up: a USB-C cable that eats R1s. Untouched, it plays by itself.
// When the R1 answers, the cable goes and plugs into it, and what's behind fades in.
window.Cable = (() => {
  const TAU = Math.PI * 2, V = '2941';
  const R1 = new Image(), BIG = new Image();
  let cv, x, W = 0, H = 0, dpr = 1, cell = 34, cols = 0, rows = 0, ox = 0, oy = 0;
  let body = [], prev = null, dir = [1, 0], turns = [], food = null, bumps = [], pops = [], pts = 0, best = 0;
  let mode = 'off', t = 0, step = 0, last = 0, raf = 0, played = false, hurt = 0, fade = 0, onScore = () => {}, plug = null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try { best = +localStorage.getItem('cable') || 0; } catch (e) {}

  const pace = () => Math.max(.085, (played ? .15 : .17) - Math.min(body.length, 40) * .0012);   // seconds a cell
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const wrap = p => [(p[0] + cols) % cols, (p[1] + rows) % rows];

  function size() {
    const r = cv.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr;
    cell = Math.max(28, Math.min(44, Math.min(W, H) / 13));
    const c = Math.max(8, Math.floor(W / cell)), q = Math.max(8, Math.floor(H / cell));
    ox = (W - c * cell) / 2; oy = (H - q * cell) / 2;
    if (c !== cols || q !== rows) { cols = c; rows = q; if (mode !== 'off' && mode !== 'plug') fresh(); }
  }
  function fresh() {
    const y = Math.floor(rows / 2), n = Math.min(6, cols - 3);
    body = []; for (let i = 0; i < n; i++) body.push([n - i, y]);
    prev = null; dir = [1, 0]; turns = []; bumps = []; pts = 0; hurt = 0; step = 0; put(); onScore(pts, best, played);
  }
  function put() {
    const free = []; for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (!body.some(b => b[0] === i && b[1] === j)) free.push([i, j]);
    // Not right at the edge, where half of it would hang out.
    const inner = free.filter(p => p[0] > 0 && p[1] > 0 && p[0] < cols - 1 && p[1] < rows - 1);
    const from = inner.length ? inner : free; food = from.length ? { at: from[Math.floor(Math.random() * from.length)], born: t, seed: Math.random() * 24 } : null;
  }
  function steer(d) {
    if (mode === 'over') { if (t - hurt > .5) { mode = 'on'; fresh(); } return; }
    if (mode !== 'on') return;
    if (!played) { played = true; pts = 0; onScore(pts, best, played); }
    const was = turns.length ? turns[turns.length - 1] : dir;
    if (d[0] === -was[0] && d[1] === -was[1] || same(d, was) || turns.length > 2) return;
    turns.push(d);
  }
  // Playing by itself: the shortest way to the R1 that isn't through the cable, or else wherever there's room.
  function think() {
    if (!food) return dir;
    const key = p => p[0] + p[1] * cols, wall = new Set(body.slice(0, -1).map(key)), seen = new Map(), q = [body[0]]; seen.set(key(body[0]), null);
    const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    for (let i = 0; i < q.length; i++) { const p = q[i]; if (same(p, food.at)) { let c = p; for (;;) { const b = seen.get(key(c)); if (same(b, body[0])) { return DIRS.find(d => same(wrap([body[0][0] + d[0], body[0][1] + d[1]]), c)); } c = b; } }
      for (const d of DIRS) { const n = [p[0] + d[0], p[1] + d[1]]; if (n[0] < 0 || n[1] < 0 || n[0] >= cols || n[1] >= rows || wall.has(key(n)) || seen.has(key(n))) continue; seen.set(key(n), p); q.push(n); } }
    return DIRS.find(d => !wall.has(key(wrap([body[0][0] + d[0], body[0][1] + d[1]]))) && !(d[0] === -dir[0] && d[1] === -dir[1])) || dir;
  }
  function advance() {
    if (!played) dir = think(); else if (turns.length) dir = turns.shift();
    const head = wrap([body[0][0] + dir[0], body[0][1] + dir[1]]), eats = food && same(head, food.at);
    if (body.slice(0, eats ? undefined : -1).some(b => same(b, head))) {
      if (!played) { fresh(); return; }
      mode = 'over'; hurt = t; if (pts > best) { best = pts; try { localStorage.setItem('cable', best); } catch (e) {} } onScore(pts, best, played, true); return;
    }
    prev = body[body.length - 1]; body.unshift(head);
    if (eats) { bumps.push(0); pops.push({ at: food.at, t, seed: food.seed }); pts++; onScore(pts, best, played); put(); } else body.pop();
    if (!played && body.length > 26) body.length = 26;
    bumps = bumps.map(b => b + 1).filter(b => b < body.length + 1);
  }

  const mid = p => [ox + (p[0] + .5) * cell, oy + (p[1] + .5) * cell];
  // The cable as points along its middle, head first, split where it leaves one side and comes in at the other.
  function lines(f) {
    const out = [], run = []; const step1 = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
    const head = mid(body[0]), from = body[1] && mid(body[1]);
    let cur = [];
    if (from && step1(body[0], body[1])) cur.push([from[0] + (head[0] - from[0]) * f, from[1] + (head[1] - from[1]) * f]);
    else { // Coming in from the other side.
      cur.push([head[0] - dir[0] * cell * (1 - f), head[1] - dir[1] * cell * (1 - f)]); cur.push([head[0] - dir[0] * cell, head[1] - dir[1] * cell]); out.push(cur); cur = [];
      if (from) cur.push([from[0] + dir[0] * cell * f, from[1] + dir[1] * cell * f]);
    }
    for (let i = 1; i < body.length; i++) { cur.push(mid(body[i])); const n = body[i + 1];
      if (n && !step1(body[i], n)) { const d = [Math.sign(body[i][0] - n[0]) * (Math.abs(body[i][0] - n[0]) > 1 ? -1 : 1), Math.sign(body[i][1] - n[1]) * (Math.abs(body[i][1] - n[1]) > 1 ? -1 : 1)], a = mid(body[i]), b = mid(n); cur.push([a[0] - d[0] * cell, a[1] - d[1] * cell]); out.push(cur); cur = [[b[0] + d[0] * cell, b[1] + d[1] * cell]]; } }
    const tail = body[body.length - 1]; if (prev && step1(prev, tail)) { const a = mid(prev), b = mid(tail); cur.push([b[0] + (a[0] - b[0]) * (1 - f), b[1] + (a[1] - b[1]) * (1 - f)]); }
    out.push(cur); return out;
  }
  function path(p) {
    const r = cell * .5; x.beginPath(); x.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length - 1; i++) x.arcTo(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], Math.min(r, Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / 1.01, Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) / 1.01));
    x.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
  }
  function wire(p, w) {
    if (p.length < 2) return; x.lineCap = 'round'; x.lineJoin = 'round';
    x.save(); x.translate(0, w * .28); path(p); x.lineWidth = w * 1.06; x.strokeStyle = 'rgba(0,0,0,.42)'; x.stroke(); x.restore();
    for (const [c, k, dy] of [['#8f8d86', 1, 0], ['#d9d7cf', .82, -.03], ['#f3f1ea', .5, -.1], ['#ffffff', .13, -.2]]) { x.save(); x.translate(0, w * dy); path(p); x.lineWidth = w * k; x.strokeStyle = c; x.stroke(); x.restore(); }
  }
  const rr = (a, b, w, h, r) => { x.beginPath(); x.roundRect(a, b, w, h, r); };
  // A USB-C plug, pointing along +x, its cable end at 0.
  function end(p, a, w, inside = 0) {
    x.save(); x.translate(p[0], p[1]); x.rotate(a); const u = w;
    // The metal: a rounded shell with its dark mouth.
    const m = 1.05 * u * (1 - inside); if (m > .02 * u) { let g = x.createLinearGradient(0, -.36 * u, 0, .36 * u); for (const [s, c] of [[0, '#f7f8fa'], [.22, '#c9ccd1'], [.55, '#8d9197'], [.8, '#b9bcc2'], [1, '#6d7076']]) g.addColorStop(s, c); x.fillStyle = g; rr(1.42 * u, -.36 * u, m, .72 * u, [0, .2 * u, .2 * u, 0]); x.fill();
      x.fillStyle = 'rgba(20,20,22,.55)'; rr(1.42 * u + m - .1 * u, -.2 * u, .07 * u, .4 * u, .03 * u); x.fill(); }
    // The grip, and the ribs where it meets the cable.
    let g = x.createLinearGradient(0, -.62 * u, 0, .62 * u); for (const [s, c] of [[0, '#ffffff'], [.35, '#eeece5'], [.75, '#c3c1b9'], [1, '#8f8d86']]) g.addColorStop(s, c); x.fillStyle = g;
    rr(.12 * u, -.62 * u, 1.34 * u, 1.24 * u, .26 * u); x.fill();
    x.fillStyle = 'rgba(0,0,0,.13)'; for (let i = 0; i < 3; i++) { rr(-.42 * u + i * .2 * u, -.5 * u, .07 * u, 1 * u, .03 * u); x.fill(); }
    x.fillStyle = '#f2420a'; rr(.62 * u, -.09 * u, .36 * u, .18 * u, .09 * u); x.fill();
    x.restore();
  }
  const ang = (a, b) => Math.atan2(a[1] - b[1], a[0] - b[0]);
  function mini(at, seed, s, alpha = 1) {
    if (!R1.complete || !R1.naturalWidth) return; const p = mid(at), z = cell * 1.62 * s, n = calm ? 0 : Math.floor((t * 9 + seed) % 24);
    x.save(); x.globalAlpha *= alpha;
    x.fillStyle = 'rgba(0,0,0,.4)'; x.beginPath(); x.ellipse(p[0], p[1] + z * .47, z * .36, z * .07, 0, 0, TAU); x.fill();
    x.drawImage(R1, n % 6 * 128, Math.floor(n / 6) * 128, 128, 128, p[0] - z / 2, p[1] - z / 2 + (calm ? 0 : Math.sin(t * 2.4 + seed) * cell * .05), z, z); x.restore();
  }
  function dots() { x.fillStyle = 'rgba(255,255,255,.045)'; for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) { x.beginPath(); x.arc(ox + i * cell, oy + j * cell, 1.1, 0, TAU); x.fill(); } }

  function draw(f) {
    const w = cell * .4; dots();
    if (food) { const a = Math.min(1, (t - food.born) / .35); mini(food.at, food.seed, .4 + .6 * (1 + 1.7 * (a - 1) ** 3 + .7 * (a - 1) ** 2)); }
    x.save(); if (mode === 'over') { const s = Math.max(0, .35 - (t - hurt)) * 22; x.translate(Math.sin(t * 90) * s, 0); }
    const l = lines(f); for (const p of [...l].reverse()) wire(p, w);
    // What it ate, on its way down the cable.
    const all = l.flat(); for (const b of bumps) { const i = Math.min(all.length - 1, b + f), k = Math.floor(i), p = all[k], q = all[Math.min(all.length - 1, k + 1)]; if (!p || Math.hypot(p[0] - q[0], p[1] - q[1]) > cell * 1.6) continue; const z = i - k, g = Math.max(0, 1 - b / body.length); x.fillStyle = `rgba(255,96,30,${.75 * g})`; x.beginPath(); x.arc(p[0] + (q[0] - p[0]) * z, p[1] + (q[1] - p[1]) * z, w * .34, 0, TAU); x.fill(); }
    const last = l[l.length - 1]; if (last.length > 1) end(last[last.length - 1], ang(last[last.length - 1], last[last.length - 2]), w);
    const h = l[0]; end(h[0], h[1] ? ang(h[0], h[1]) : Math.atan2(dir[1], dir[0]), w); x.restore();
    pops = pops.filter(p => t - p.t < .45); for (const p of pops) { const a = (t - p.t) / .45, c = mid(p.at); mini(p.at, p.seed, 1 + a * .5, (1 - a) ** 2); x.strokeStyle = `rgba(255,79,23,${(1 - a) * .8})`; x.lineWidth = 2; x.beginPath(); x.arc(c[0], c[1], cell * (.6 + a), 0, TAU); x.stroke(); }
  }

  // ---- The R1 answered ----
  // The big R1 comes in on the right of the middle; the cable swings round to its left side, where its port is.
  const ease = a => a < .5 ? 4 * a ** 3 : 1 - (2 - 2 * a) ** 3 / 2, out = a => 1 - (1 - a) ** 3, clamp = a => Math.max(0, Math.min(1, a));
  function start(done, box) {
    if (mode === 'plug') return; if (mode === 'off') { done(); return; }
    const l = lines(step / pace()).reduce((a, b) => a.length > b.length ? a : b); if (pts > best && played) try { localStorage.setItem('cable', best = pts); } catch (e) {}
    // The cable as it lies, as evenly spaced points, to be pulled along behind its plug.
    let pts2 = []; for (let i = 0; i < l.length - 1; i++) { const n = Math.max(1, Math.round(Math.hypot(l[i][0] - l[i + 1][0], l[i][1] - l[i + 1][1]) / 7)); for (let k = 0; k < n; k++) pts2.push([l[i][0] + (l[i + 1][0] - l[i][0]) * k / n, l[i][1] + (l[i + 1][1] - l[i][1]) * k / n]); }
    // Never shorter than a hand's width: the rest lies on in the same line.
    { const e = pts2[pts2.length - 1], q = pts2[Math.max(0, pts2.length - 3)], d = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1, u = [(e[0] - q[0]) / d, (e[1] - q[1]) / d]; for (let k = 1; pts2.length < 40; k++) pts2.push([e[0] + u[0] * 7 * k, e[1] + u[1] * 7 * k]); }
    plug = { t0: t, done, rope: pts2, a0: h0(l), box, said: false }; mode = 'plug';
  }
  const h0 = l => l[1] ? ang(l[0], l[1]) : Math.atan2(dir[1], dir[0]);
  function plugIn(dt) {
    const p = plug, a = t - p.t0, T = calm ? .5 : 1.25, w = cell * .4, b = p.box ? p.box() : { x: W / 2, y: H / 2, s: Math.min(W, H) * .6 };
    dots();
    const grow = clamp(a / .5), s = b.s * (.72 + .28 * out(grow)); x.save(); x.globalAlpha = out(grow);
    const bx = b.x, by = b.y;
    // Its port is on its left edge (the picture has a margin around the R1).
    const L = 2.45 * w, port = [bx - s * .448, by + s * .02], go = ease(clamp((a - .12) / (T - .12))), inn = ease(clamp((a - T) / .22));
    if (p.rope0 === undefined) { p.rope0 = [...p.rope[0]]; }
    const far = [port[0] - L - w * 1.2, port[1]], s0 = p.rope0, k1 = [s0[0] + Math.cos(p.a0) * cell * 3, s0[1] + Math.sin(p.a0) * cell * 3], k2 = [far[0] - Math.max(cell * 4, W * .22), far[1]];
    const B = u => [0, 1].map(i => (1 - u) ** 3 * s0[i] + 3 * (1 - u) ** 2 * u * k1[i] + 3 * (1 - u) * u * u * k2[i] + u ** 3 * far[i]);
    const head = B(go), q = B(Math.max(0, go - .02)), an = go > .02 && go < .999 ? ang(head, q) : go >= .999 ? 0 : p.a0; const hx = head[0] + inn * (w * 1.2 + w * 1.02), hy = head[1];
    // The rest of the cable follows, each bit a fixed way behind the one before.
    const r = p.rope; r[0] = [hx, hy]; for (let i = 1; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]) || 1, g = Math.min(1, 7 / d); r[i] = [r[i - 1][0] + (r[i][0] - r[i - 1][0]) * g, r[i - 1][1] + (r[i][1] - r[i - 1][1]) * g]; }
    // Plugged in, it tidies itself away to the left.
    if (a > T + .2) { const z = 1 - Math.exp(-dt * 5); for (let i = 1; i < r.length; i++) { r[i][0] += (hx - i * 7 - r[i][0]) * z; r[i][1] += (hy + Math.sin(Math.min(1, i / 60) * Math.PI) * 26 - r[i][1]) * z; } }
    x.globalAlpha = 1; x.lineCap = 'round'; x.lineJoin = 'round';
    for (const [c, k, dy] of [['rgba(0,0,0,.42)', 1.06, .28], ['#8f8d86', 1, 0], ['#d9d7cf', .82, -.03], ['#f3f1ea', .5, -.1], ['#ffffff', .13, -.2]]) { x.beginPath(); x.moveTo(r[0][0], r[0][1] + w * dy); for (let i = 1; i < r.length - 1; i++) x.quadraticCurveTo(r[i][0], r[i][1] + w * dy, (r[i][0] + r[i + 1][0]) / 2, (r[i][1] + r[i + 1][1]) / 2 + w * dy); x.lineWidth = w * k; x.strokeStyle = c; x.stroke(); }
    const e = r[r.length - 1], e1 = r.findLast(z => Math.hypot(z[0] - e[0], z[1] - e[1]) > 4) || r[0]; end(e, ang(e, e1), w);
    end([hx, hy], an, w, inn);
    x.globalAlpha = out(grow); x.drawImage(BIG, bx - s / 2, by - s / 2, s, s);
    // In: the screen comes on.
    const lit = clamp((a - T - .22) / .3); if (lit > 0) { const g = x.createRadialGradient(bx - s * .11, by, 0, bx - s * .11, by, s * .75); g.addColorStop(0, `rgba(255,96,30,${.3 * lit * (1 - .6 * clamp((a - T - .5) / .5))})`); g.addColorStop(1, 'rgba(255,96,30,0)'); x.fillStyle = g; x.globalCompositeOperation = 'lighter'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
      x.globalAlpha = lit; x.fillStyle = '#fff'; x.font = `600 ${s * .088}px -apple-system,"SF Pro Display",Inter,Helvetica,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Connected', bx - s * .105, by - s * .02); }
    x.restore(); if (a > T + .22 && !p.buzz) { p.buzz = 1; try { navigator.vibrate && navigator.vibrate(18); } catch (e) {} }
    if (a > T + (calm ? .3 : .75) && !p.said) { p.said = true; p.done(); }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; t += dt;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    if (mode === 'plug') { plugIn(dt); return; }
    if (mode === 'on') { step += dt; while (step >= pace() && mode === 'on') { step -= pace(); advance(); } }
    draw(mode === 'over' ? 1 : Math.min(1, step / pace()));
  }
  const KEYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
  const typed = e => { if (e.target.closest && e.target.closest('input') || e.metaKey || e.ctrlKey) return; const d = KEYS[e.key] || KEYS[(e.key || '').toLowerCase()]; if (d) { e.preventDefault(); steer(d); } else if (e.key === ' ' && mode === 'over') { e.preventDefault(); steer(dir); } };
  let from = null;
  const down = e => { from = [e.clientX, e.clientY]; if (mode === 'over') steer(dir); };
  // Swipes count as they're made, not when the finger lifts, so one stroke can turn twice.
  const move = e => { if (!from) return; const dx = e.clientX - from[0], dy = e.clientY - from[1]; if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return; from = [e.clientX, e.clientY]; steer(Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]); };
  const up = () => { from = null; };
  return {
    start(canvas, score) {
      if (mode !== 'off') return; cv = canvas; x = cv.getContext('2d'); onScore = score || onScore; if (!R1.src) { R1.src = './r1s.png?v=' + V; BIG.src = './r1.png?v=' + V; }
      played = false; mode = 'on'; cols = rows = 0; size(); last = performance.now(); raf = requestAnimationFrame(frame);
      addEventListener('resize', size); addEventListener('keydown', typed); cv.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up);
    },
    plug: start,
    stop() { if (mode === 'off') return; mode = 'off'; plug = null; cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('keydown', typed); cv.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); },
    get on() { return mode !== 'off'; }, get plugged() { return mode === 'plug' && plug.said; }, get plugging() { return mode === 'plug' && !plug.said; }, get playing() { return played && mode === 'on'; },
  };
})();
