// AC Remote: the Rabbit R1 in 3D (built from measurements of the real one), its live
// screen on the glass, and every part working: tap and swipe the screen, roll the wheel
// for volume, press the side button for Jarvis, click the camera to open it. The camera
// drum turns to face you whenever the R1's camera is in use.
import * as THREE from 'three';
import { RoomEnvironment } from './RoomEnvironment.js';

const g = id => document.getElementById(id);
let code = new URLSearchParams(location.search).get('code') || sessionStorage.getItem('c') || '';
const q = () => 'code=' + code;
const key = k => fetch('/key?k=' + k + '&' + q());
const note = t => { g('note').textContent = t; };

async function go() {
  try {
    const r = await fetch('/info?' + q()); if (!r.ok) throw 0;
    sessionStorage.setItem('c', code); g('gate').hidden = true; g('app').hidden = false; g('err').textContent = '';
    start();
  } catch (e) { g('err').textContent = code.length === 6 ? "That code isn't right" : ''; }
}
g('code').addEventListener('input', e => { code = e.target.value.replace(/\D/g, ''); e.target.value = code; if (code.length === 6) go(); });
if (code) { g('code').value = code; go(); }

/* ---------- The model. Units are millimetres; the R1 is 78 × 78 × 13. ---------- */
const W = 78, H = 78, D = 13, CORNER = 8.5, BEV = 2.2;
const FRONT = D / 2;
const ORANGE = 0xf2420a;

function rrect(w, h, r, x = 0, y = 0) {
  const s = new THREE.Shape(), l = x - w / 2, b = y - h / 2;
  s.moveTo(l + r, b); s.lineTo(l + w - r, b); s.quadraticCurveTo(l + w, b, l + w, b + r);
  s.lineTo(l + w, b + h - r); s.quadraticCurveTo(l + w, b + h, l + w - r, b + h);
  s.lineTo(l + r, b + h); s.quadraticCurveTo(l, b + h, l, b + h - r);
  s.lineTo(l, b + r); s.quadraticCurveTo(l, b, l + r, b);
  return s;
}
function holePath(w, h, r, x, y) { const s = rrect(w, h, r, x, y); const p = new THREE.Path(); p.curves = s.curves; return p; }

// The R1's skin: embossed carbon twill, rows of short dashes stepping diagonally.
// One canvas gives both the colour and the bump.
function carbonCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#16181b'; x.fillRect(0, 0, 256, 256);
  // Rows 8px tall; in each, dashes in pairs every 64px, shifted 8px per row, so the
  // pairs stack into stripes rising at 45° like the real skin.
  for (let j = 0; j < 32; j++) {
    const gy = j * 8, off = (256 - j * 8) % 64;
    for (let k = -1; k < 5; k++) for (const d of [0, 16]) {
      const gx = off + k * 64 + d;
      const gr = x.createLinearGradient(0, gy, 0, gy + 8);
      gr.addColorStop(0, '#555b63'); gr.addColorStop(0.4, '#383c42'); gr.addColorStop(1, '#1c1f23');
      x.fillStyle = gr; x.fillRect(gx + 1, gy + 1, 14, 6);
      x.fillStyle = 'rgba(255,255,255,0.07)'; x.fillRect(gx + 2, gy + 3, 12, 0.6); x.fillRect(gx + 2, gy + 5, 12, 0.6);
    }
  }
  return c;
}
let carbonCv;
function carbonTexture(bump) {
  carbonCv = carbonCv || carbonCanvas();
  const t = new THREE.CanvasTexture(carbonCv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 34, 1 / 34);
  if (!bump) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// Speaker grille on the back: orange with a hex grid of holes.
function grilleTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#f2420a'; x.fillRect(0, 0, 128, 256); x.fillStyle = '#2a0a02';
  for (let r = 0, y = 10; y < 248; r++, y += 6.4) for (let xx = 10 + (r % 2) * 3.7; xx < 120; xx += 7.4) { x.beginPath(); x.arc(xx, y, 2.1, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function planarUV(mesh, sx, sy, ox = 0, oy = 0) {
  const uv = mesh.geometry.attributes.uv, pos = mesh.geometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - ox) * sx + 0.5, (pos.getY(i) - oy) * sy + 0.5);
  uv.needsUpdate = true;
}

let renderer, scene, cam, device, screenMesh, screenCanvas, screenTex, drum, wheel, ptt, cameraHit;
const REST_X = -0.07, REST_Y = 0.12;
let rot = 0, spin = 0, spinTarget = 0, frameLand = false;
let drumAngle = 1.75, drumTarget = 1.75, wheelSpin = 0, tiltX = REST_X, tiltY = REST_Y, aimX = REST_X, aimY = REST_Y;

function build() {
  const holder = g('stage');
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.82;
  holder.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
  const sun = new THREE.DirectionalLight(0xfff4ea, 1.6); sun.position.set(-60, 90, 120); scene.add(sun);
  cam = new THREE.PerspectiveCamera(18, 1, 10, 2000); cam.position.set(0, 0, 210);

  device = new THREE.Group(); scene.add(device);

  // Measured from photos of the real R1: the camera sits in a thick orange frame at the
  // top right, the smooth wheel in an orange-lined opening just below it, the push-to-talk
  // button is a metal disc on the right edge level with the wheel, and the back has the
  // speaker grille under them. Camera and wheel go right through, front to back.
  const CAM = { x: 30.6, y: 30.8, w: 12.6, h: 12.4, win: 7.4, winH: 7.0 };
  const WHL = { x: 30.6, y: 12.6, w: 13.2, h: 14.2 };
  const GRL = { x: 30.6, y: -13.2, w: 12.6, h: 25 };
  const bodyShape = rrect(W - 2 * BEV, H - 2 * BEV, CORNER - BEV);
  bodyShape.holes.push(holePath(CAM.w - 1.2, CAM.h - 1.2, 3.6, CAM.x, CAM.y), holePath(WHL.w, WHL.h, 3.2, WHL.x, WHL.y));
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: D - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 8, curveSegments: 24 });
  bodyGeo.translate(0, 0, -(D - 2 * BEV) / 2);
  const orange = new THREE.MeshPhysicalMaterial({ color: ORANGE, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  device.add(new THREE.Mesh(bodyGeo, orange));
  // The bevel narrows the openings at each face; line them straight with orange sleeves.
  const lining = new THREE.MeshStandardMaterial({ color: 0xd63a08, roughness: 0.7, side: THREE.DoubleSide });
  {
    const f = rrect(WHL.w + 3, WHL.h + 3, 4.5, WHL.x, WHL.y); f.holes.push(holePath(WHL.w, WHL.h, 3.2, WHL.x, WHL.y));
    const sl = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: D + 0.02, bevelEnabled: false, curveSegments: 16 }), lining);
    sl.position.z = -FRONT - 0.01; device.add(sl);
    // A floor halfway in on each side, so you never see through past the wheel.
    for (const z of [1.2, -1.2]) { const fl = new THREE.Mesh(new THREE.ShapeGeometry(rrect(WHL.w, WHL.h, 3.2, WHL.x, WHL.y), 12), lining); fl.position.z = z; device.add(fl); }
  }
  // The camera's thick orange frame, on the front and on the back.
  const frameMat = new THREE.MeshPhysicalMaterial({ color: 0xff4a0f, roughness: 0.5, clearcoat: 0.3 });
  for (const side of [1, -1]) {
    const f = rrect(CAM.w, CAM.h, 4.2, CAM.x, CAM.y); f.holes.push(holePath(CAM.win, CAM.winH, 2.2, CAM.x, CAM.y));
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: 2.4, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 3, curveSegments: 24 }), frameMat);
    m.position.z = side > 0 ? FRONT - 2.0 : -FRONT - 0.65; device.add(m);
  }

  // The carbon skins, front and back, with their cut-outs.
  const skinMat = new THREE.MeshPhysicalMaterial({ map: carbonTexture(), bumpMap: carbonTexture(true), bumpScale: 1.4, roughness: 0.62, clearcoat: 0.35, clearcoatRoughness: 0.45, side: THREE.DoubleSide });
  const front = rrect(W - 1.2, H - 1.2, CORNER - 0.6);
  front.holes.push(holePath(CAM.w + 0.4, CAM.h + 0.4, 4.4, CAM.x, CAM.y), holePath(WHL.w, WHL.h, 3.2, WHL.x, WHL.y));
  const skinF = new THREE.Mesh(new THREE.ShapeGeometry(front, 24), skinMat); skinF.position.z = FRONT + 0.02; device.add(skinF);
  const back = rrect(W - 1.2, H - 1.2, CORNER - 0.6);
  back.holes.push(holePath(CAM.w + 0.4, CAM.h + 0.4, 4.4, CAM.x, CAM.y), holePath(WHL.w, WHL.h, 3.2, WHL.x, WHL.y), holePath(GRL.w + 0.4, GRL.h + 0.4, 5.2, GRL.x, GRL.y));
  const skinB = new THREE.Mesh(new THREE.ShapeGeometry(back, 24), skinMat); skinB.position.z = -FRONT - 0.02; device.add(skinB);
  for (const m of [skinF, skinB]) { const uv = m.geometry.attributes.uv, pos = m.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i)); }
  // Speaker grille on the back.
  const grille = new THREE.Mesh(new THREE.ExtrudeGeometry(rrect(GRL.w, GRL.h, 5, GRL.x, GRL.y), { depth: 0.6, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 3, curveSegments: 20 }),
    [new THREE.MeshPhysicalMaterial({ map: grilleTexture(), roughness: 0.6, side: THREE.DoubleSide }), frameMat]);
  planarUV(grille, 1 / GRL.w, 1 / GRL.h, GRL.x, GRL.y);
  grille.position.z = -FRONT - 0.4; device.add(grille);

  // Black glass panel round the screen.
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(rrect(54, 72.6, 7, -9.6, 0), 24),
    new THREE.MeshPhysicalMaterial({ color: 0x030303, roughness: 0.06, clearcoat: 1, reflectivity: 0.6 }));
  glass.position.z = FRONT + 0.06; device.add(glass);

  // The screen: 43 × 57 mm, 3:4, fed with the R1's live picture.
  screenCanvas = document.createElement('canvas'); screenCanvas.width = 480; screenCanvas.height = 640;
  const sx = screenCanvas.getContext('2d'); sx.fillStyle = '#000'; sx.fillRect(0, 0, 480, 640);
  screenTex = new THREE.CanvasTexture(screenCanvas); screenTex.colorSpace = THREE.SRGBColorSpace; screenTex.anisotropy = 8;
  screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(43.1, 57.4), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
  screenMesh.position.set(-9.35, 1.5, FRONT + 0.1); device.add(screenMesh);
  // A faint reflection on the glass, so it reads as glass and not a sticker.
  const sheen = new THREE.Mesh(new THREE.PlaneGeometry(43.1, 57.4), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.05, roughness: 0.05, clearcoat: 1 }));
  sheen.position.set(-9.35, 1.5, FRONT + 0.14); device.add(sheen);

  // Camera drum: a roller inside the frame. At rest you see its plain orange side through
  // the window; when the R1's camera is on, it turns so the lens faces you.
  drum = new THREE.Group(); drum.position.set(CAM.x, CAM.y, 0); device.add(drum);
  const DR = 5.9;   // fills the body, so its face sits just under the frame on both sides
  const drumMesh = new THREE.Mesh(new THREE.CylinderGeometry(DR, DR, CAM.win + 2.4, 64), new THREE.MeshPhysicalMaterial({ color: ORANGE, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.15 }));
  drumMesh.rotation.z = Math.PI / 2; drum.add(drumMesh);
  // The lens, as on the real one: a small dark ring set into the orange drum, a darker
  // centre, and a pinpoint of light on the glass.
  const lensRing = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.6, 48), new THREE.MeshPhysicalMaterial({ color: 0x3a2419, roughness: 0.6, clearcoat: 0.3 }));
  lensRing.rotation.x = Math.PI / 2; lensRing.position.z = DR - 0.22; drum.add(lensRing);
  const lensGlass = new THREE.Mesh(new THREE.CircleGeometry(0.72, 40), new THREE.MeshPhysicalMaterial({ color: 0x030304, roughness: 0.04, clearcoat: 1, iridescence: 0.5 }));
  lensGlass.position.z = DR + 0.09; drum.add(lensGlass);
  const glint = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  glint.position.set(0.18, 0.1, DR + 0.1); drum.add(glint);
  cameraHit = drumMesh;

  // The wheel: smooth, glossy, with rounded ends, sitting high in its opening.
  const WR = 6.1, WL = WHL.w - 2.2, RE = 1.6;
  const prof = [new THREE.Vector2(0, -WL / 2)];
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; prof.push(new THREE.Vector2(WR - RE + Math.sin(a) * RE, -WL / 2 + RE - Math.cos(a) * RE)); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; prof.push(new THREE.Vector2(WR - RE + Math.cos(a) * RE, WL / 2 - RE + Math.sin(a) * RE)); }
  prof.push(new THREE.Vector2(0, WL / 2));
  wheel = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), new THREE.MeshPhysicalMaterial({ color: 0xff4810, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 }));
  wheel.rotation.z = Math.PI / 2; wheel.position.set(WHL.x, WHL.y + 0.9, 0);
  device.add(wheel);

  // Push-to-talk: a brushed metal disc on the right edge, level with the wheel.
  ptt = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 1.6, 40), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.9, roughness: 0.32 }));
  ptt.rotation.z = Math.PI / 2; ptt.position.set(W / 2 + 0.3, 15, 0); device.add(ptt);

  resize(); addEventListener('resize', resize);
  wire();
  renderer.setAnimationLoop(frame);
}

function resize() {
  const w = g('stage').clientWidth, h = Math.round(w * 0.86);
  renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
  // Fit the R1 with a margin whatever the width.
  cam.position.z = (H * 1.18) / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) * Math.max(1, 1.05 / cam.aspect);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  tiltX += (aimX - tiltX) * Math.min(1, dt * 6); tiltY += (aimY - tiltY) * Math.min(1, dt * 6);
  spin += (spinTarget - spin) * Math.min(1, dt * 5);   // turns with the R1, smoothly
  device.rotation.set(tiltX, tiltY, spin);
  drumAngle += (drumTarget - drumAngle) * Math.min(1, dt * 4); drum.rotation.x = drumAngle;
  wheel.rotation.x = wheelSpin;
  renderer.render(scene, cam);
}

/* ---------- Input: rays from the pointer into the model. ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function hit(e, objs) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, cam); return ray.intersectObjects(objs, false)[0];
}
// Where on the screen (0..1, top-left origin) a pointer is, even past its edge mid-swipe.
function screenPoint(e) {
  const h = hit(e, [screenMesh]); if (h) return [h.uv.x, 1 - h.uv.y];
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(screenMesh.getWorldQuaternion(new THREE.Quaternion())), screenMesh.getWorldPosition(new THREE.Vector3()));
  const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(plane, p)) return null;
  screenMesh.worldToLocal(p); return [p.x / 43.1 + 0.5, 0.5 - p.y / 57.4];
}
let mode = null, down = null, wheelY = 0, wheelX = 0, acc = 0;
function roll(d) { wheelSpin += d * 0.02; acc += d; if (Math.abs(acc) > 36) { key(acc < 0 ? 'volup' : 'voldown'); acc = 0; } }
const in01 = v => Math.max(0, Math.min(1, v));
// A finger on the R1's screen as it moves (from anywhere, over the live link). False without one:
// then the tap or swipe is sent whole when the finger lifts.
let held = null;                       // where the finger that's down is
const finger = (kind, p) => {
  if (!(window.acTunnel && window.acTunnel.touch && window.acTunnel.touch(kind, p[0], p[1]))) { if (kind === 'u') held = null; return false; }
  held = kind === 'u' ? null : p; return true;
};
// Moves go out once per picture at most: an iPad reports twice as many, and each one is work for the R1.
let moving = null;
const move = p => { if (!moving) requestAnimationFrame(() => { const m = moving; moving = null; if (m && held) finger('m', m); }); moving = p; };
// While it's down, the R1 hears so twice a second. If that stops, it lifts the finger itself.
setInterval(() => { if (held) finger('m', held); }, 500);
// Leaving the page with a finger down lifts it.
const letGo = () => { if (held) finger('u', held); };
addEventListener('blur', letGo); addEventListener('pagehide', letGo); document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
// A finger is never quite still. Until it has really moved, it counts as a tap where it landed:
// with small buttons, a wobble would otherwise turn the tap into a tiny scroll.
const wobble = (d, e) => { if (!d.gone && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) > (e.pointerType === 'mouse' ? 3 : 8)) d.gone = true; return !d.gone; };
function wire() {
  const c = renderer.domElement; c.style.touchAction = 'none';
  c.addEventListener('pointerdown', e => {
    c.setPointerCapture(e.pointerId);
    const h = hit(e, [screenMesh, wheel, ptt, cameraHit]);
    if (h && h.object === screenMesh) { mode = 'screen'; down = { id: e.pointerId, cx: e.clientX, cy: e.clientY, p: [h.uv.x, 1 - h.uv.y], t: Date.now() }; down.live = finger('d', toR1(down.p)); }
    else if (h && h.object === wheel) { mode = 'wheel'; wheelY = e.clientY; wheelX = e.clientX; }
    else if (h && h.object === ptt) { mode = null; ptt.position.x -= 0.5; setTimeout(() => ptt.position.x += 0.5, 160); key('jarvis'); note('Jarvis is listening on the R1.'); }
    else if (h && h.object === cameraHit) { mode = null; key('camera'); note('Opening the camera on the R1.'); }
    else { mode = 'tilt'; down = { x: e.clientX, y: e.clientY, ax: aimX, ay: aimY }; }
  });
  c.addEventListener('pointermove', e => {
    if (mode === 'screen' && down && down.id !== e.pointerId) return;
    if (mode === 'screen' && down && down.live) { if (wobble(down, e)) return; const p = screenPoint(e); if (p) { down.last = toR1(p.map(in01)); move(down.last); } return; }
    if (mode === 'wheel') {
      // Turned sideways, the wheel rolls left and right on screen.
      const d = rot === 1 ? -(e.clientX - wheelX) : rot === 3 ? (e.clientX - wheelX) : (e.clientY - wheelY);
      roll(d); wheelY = e.clientY; wheelX = e.clientX;
    }
    else if (mode === 'tilt') { aimY = down.ay + (e.clientX - down.x) * 0.006; aimX = down.ax + (e.clientY - down.y) * 0.006; aimY = Math.max(-0.7, Math.min(0.7, aimY)); aimX = Math.max(-0.5, Math.min(0.5, aimX)); }
    else if (!mode) {
      const r = c.getBoundingClientRect(); // gentle look toward the pointer
      aimY = REST_Y + ((e.clientX - r.left) / r.width - 0.5) * 0.1; aimX = REST_X + ((e.clientY - r.top) / r.height - 0.5) * 0.07;
      const h = hit(e, [screenMesh, wheel, ptt, cameraHit]);
      c.style.cursor = !h ? 'grab' : h.object === wheel ? (rot === 1 || rot === 3 ? 'ew-resize' : 'ns-resize') : 'pointer';
    }
  });
  c.addEventListener('pointerup', e => {
    if (mode === 'screen' && down && down.id !== e.pointerId) return;   // an earlier finger: the newest one counts
    if (mode === 'screen' && down && down.live) { const p = wobble(down, e) ? down.p : screenPoint(e); finger('u', p ? toR1(p.map(in01)) : down.last || toR1(down.p)); }
    else if (mode === 'screen' && down) {
      const p = screenPoint(e) || down.p, ms = Math.max(50, Date.now() - down.t), dd = Math.hypot(p[0] - down.p[0], p[1] - down.p[1]);
      const a = toR1(down.p), b = toR1([Math.max(0, Math.min(1, p[0])), Math.max(0, Math.min(1, p[1]))]);
      let u = '/tap?x=' + a[0].toFixed(4) + '&y=' + a[1].toFixed(4) + '&ms=' + Math.min(ms, 1500);
      if (dd > 0.02) u += '&x2=' + b[0].toFixed(4) + '&y2=' + b[1].toFixed(4);
      fetch(u + '&' + q());
    }
    if (mode === 'tilt') { aimX = REST_X; aimY = REST_Y; }
    mode = null; down = null;
  });
  c.addEventListener('pointercancel', e => { if (mode === 'screen' && down && down.id !== e.pointerId) return; if (mode === 'screen' && down && down.live) finger('u', down.last || toR1(down.p)); mode = null; down = null; });
  c.addEventListener('wheel', e => { const h = hit(e, [wheel, screenMesh]); if (h && h.object === wheel) { e.preventDefault(); roll(e.deltaY); } }, { passive: false });
}

/* ---------- The live screen and the R1's state. ---------- */
let lastFrame = -1, fails = 0, blobUrl = null;
const live = () => { fails = 0; g('dot').className = 'on'; g('st').textContent = 'R1 connected'; };
const lost = () => { g('dot').className = ''; g('st').textContent = 'Reconnecting'; };

// A sideways picture is drawn turned onto the (upright) screen, so once the model has
// turned a quarter, it reads the right way up and fills the screen.
function paint(sx, img, w, h) {
  frameLand = w > h;
  sx.setTransform(1, 0, 0, 1, 0, 0);
  if (frameLand) {
    if (rot === 3) { sx.translate(480, 0); sx.rotate(Math.PI / 2); } else { sx.translate(0, 640); sx.rotate(-Math.PI / 2); }
    sx.drawImage(img, 0, 0, 640, 480);
    sx.setTransform(1, 0, 0, 1, 0, 0);
  } else sx.drawImage(img, 0, 0, 480, 640);
}
// A point on the model's screen (upright, 0..1 from top left) as a point on the R1's screen as it is now.
function toR1([u, v]) {
  if (!frameLand) return [u, v];
  return rot === 3 ? [v, 1 - u] : [1 - v, u];
}

// Newest-frame-wins drawing: if frames arrive faster than they can be decoded, the ones
// in between are skipped, so the picture never falls behind the R1.
let pending = null, drawing = false;
function show(bytes) { pending = bytes; if (!drawing) pump(); }
async function pump() {
  drawing = true;
  const sx = screenCanvas.getContext('2d');
  while (pending) {
    const blob = new Blob([pending], { type: 'image/jpeg' }); pending = null;
    try {
      if (window.createImageBitmap) {                 // decoded off the main thread
        const bmp = await createImageBitmap(blob); paint(sx, bmp, bmp.width, bmp.height); bmp.close();
      } else {
        const img = new Image(); const u = URL.createObjectURL(blob); img.src = u; await img.decode(); paint(sx, img, img.naturalWidth, img.naturalHeight); URL.revokeObjectURL(u);
      }
      screenTex.needsUpdate = true;
      if (document.body.classList.contains('full')) { const u = URL.createObjectURL(blob); g('flat').src = u; if (blobUrl) URL.revokeObjectURL(blobUrl); blobUrl = u; }
    } catch (e) {}
  }
  drawing = false;
}

// One open connection that the R1 pushes every new frame down.
async function stream() {
  // The R1 sends at least one (empty) frame a second; 4 s of silence means the connection
  // has quietly died, so it's dropped and a new one made, instead of a frozen picture.
  const ctl = new AbortController();
  let quiet = setTimeout(() => ctl.abort(), 6000);
  const r = await fetch('/stream?' + q(), { cache: 'no-store', signal: ctl.signal });
  if (!r.ok || !r.body) throw 0;
  const rd = r.body.getReader();
  let buf = new Uint8Array(1 << 20), have = 0;
  live();
  for (;;) {
    clearTimeout(quiet); quiet = setTimeout(() => ctl.abort(), 4000);
    const { value, done } = await rd.read(); if (done) { clearTimeout(quiet); throw 0; }
    if (have + value.length > buf.length) { const nb = new Uint8Array(Math.max(buf.length * 2, have + value.length)); nb.set(buf.subarray(0, have)); buf = nb; }
    buf.set(value, have); have += value.length;
    let at = 0;
    while (have - at >= 8) {
      const len = (buf[at] << 24 | buf[at + 1] << 16 | buf[at + 2] << 8 | buf[at + 3]) >>> 0;
      if (have - at < 8 + len) break;
      if (len > 0) { lastFrame = (buf[at + 4] << 24 | buf[at + 5] << 16 | buf[at + 6] << 8 | buf[at + 7]) >>> 0; show(buf.slice(at + 8, at + 8 + len)); }
      at += 8 + len;
    }
    if (at > 0) { buf.copyWithin(0, at, have); have -= at; }
    live();
  }
}
// The old way, one request per frame: used only if the stream can't run.
async function poll() {
  for (;;) {
    try {
      const r = await fetch('/frame?after=' + lastFrame + '&' + q(), { cache: 'no-store' }); if (!r.ok) throw 0;
      const n = +r.headers.get('X-Frame'); const b = new Uint8Array(await r.arrayBuffer());
      if (b.length && n !== lastFrame) { lastFrame = n; show(b); }
      live();
    } catch (e) { fails++; lost(); await new Promise(s => setTimeout(s, Math.min(3000, 400 * fails))); }
  }
}
// From anywhere: the live link carries the screen as video, with the R1's sound in step.
// It's drawn onto the model's screen, or shown as-is in full screen. Resolves 'again' when
// it stopped after working (so it's started afresh), false if it never started (then the
// pictures come one by one). ?pictures skips it.
let sound = false, player = null;
// One player for the whole visit: Safari only lets a player make sound once a tap has started
// it, so a new one after a reconnect would stay silent.
let theOne = null;
const onePlayer = () => {
  if (theOne) return theOne;
  theOne = Object.assign(document.createElement('video'), { autoplay: true, playsInline: true });
  theOne.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.append(theOne); return theOne;
};
// And if it's blocked all the same, the next touch anywhere brings the sound back.
for (const t of ['pointerup', 'click', 'keydown']) addEventListener(t, () => { if (sound && player && (player.muted || player.paused)) { player.muted = false; player.play().catch(() => {}); } }, true);
function liveVideo() {
  return new Promise(done => {
    const vt = window.acTunnel; if (!vt || !vt.live || /[?&]pictures\b/.test(location.search)) return done(false);
    const sx = screenCanvas.getContext('2d', { alpha: false });
    const v = onePlayer(); v.muted = !sound;
    let started = false, over = false, seen = 0, watch = 0;
    const end = why => {
      if (over) return; over = true; clearTimeout(giveUp); clearInterval(watch);
      if (why) console.log('live link ended:', why);
      document.body.classList.remove('vid', 'held'); v.srcObject = null; player = null; lost();
      done(started ? 'again' : false);
    };
    const giveUp = setTimeout(() => { if (!started) { vt.live(false); end('no picture in 15 s'); } }, 15000);
    vt.live(true, stream => {
      v.srcObject = stream; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); player = v;
      const fv = g('flatv'); fv.srcObject = stream; fv.play().catch(() => {});
      // Shows one picture: on the model's screen, or (when pictures are held back to match
      // their sound) on the full screen's own canvas. Otherwise full screen shows the video itself.
      const fc = g('flatc'), fx = fc && fc.getContext('2d', { alpha: false });
      const put = (img, w, h) => {
        frameLand = w > h;
        if (!document.body.classList.contains('full')) { paint(sx, img, w, h); screenTex.needsUpdate = true; }
        else if (document.body.classList.contains('held') && fx) { if (fc.width !== w || fc.height !== h) { fc.width = w; fc.height = h; } fx.drawImage(img, 0, 0); }
      };
      const line = [], spare = []; let ticking = false;    // pictures waiting their turn (copies, reused)
      const copy = (w, h) => {
        const k = spare.pop() || document.createElement('canvas'); if (k.width !== w || k.height !== h) { k.width = w; k.height = h; }
        k.getContext('2d', { alpha: false }).drawImage(v, 0, 0); return k;
      };
      const turn = () => {
        const now = performance.now(); let f = null;
        while (line.length && line[0].at <= now + 4) { if (f) spare.push(f.img); f = line.shift(); }
        if (f) { put(f.img, f.img.width, f.img.height); spare.push(f.img); }
        if (line.length && !over) requestAnimationFrame(turn); else { ticking = false; line.length = 0; }
      };
      const onFrame = () => {
        if (over) return;
        if (v.videoWidth) {
          if (!started) { started = true; clearTimeout(giveUp); document.body.classList.add('vid'); }
          seen = Date.now();
          const lag = vt.lag(), held = lag > 30;
          document.body.classList.toggle('held', held);
          let kept = false;
          if (held && line.length < 90) { line.push({ img: copy(v.videoWidth, v.videoHeight), at: performance.now() + lag }); kept = true; }
          if (kept) { if (!ticking) { ticking = true; requestAnimationFrame(turn); } }
          else { while (line.length) spare.push(line.shift().img); put(v, v.videoWidth, v.videoHeight); }   // older ones still waiting are dropped
          live();
        }
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(onFrame); else requestAnimationFrame(onFrame);
      };
      onFrame();
      // The R1 sends at least two pictures a second, even of a still screen: 5 s of nothing
      // means the link has died, so a new one is made instead of leaving a frozen picture.
      let hid = false;
      watch = setInterval(() => {
        if (document.hidden) { hid = true; return; }       // browsers pause video in a hidden tab
        if (hid) { hid = false; seen = Date.now(); return; }
        if (started && v.requestVideoFrameCallback && Date.now() - seen > 5000) { vt.live(false); end('picture froze'); }
      }, 1000);
    }, end);
  });
}
async function frames() {
  let streamFails = 0;
  // From anywhere: the live link, for as long as it can be made. Pictures only fill in when it
  // can't, and when they stop too, the live link gets another try.
  for (let never = 0; ;) {
    if (window.acTunnel) {
      await window.acTunnel.ready();
      while (never < 2) { if ((await liveVideo()) === 'again') never = 0; else never++; await new Promise(r => setTimeout(r, 500)); await window.acTunnel.ready(); }
      never = 1;
    }
    try { await stream(); } catch (e) {
      streamFails++; fails++; lost();
      if (streamFails >= 3 && fails >= 3 && !window.acTunnel) return poll();
      await new Promise(s => setTimeout(s, Math.min(3000, 400 * fails)));
    }
  }
}
// The R1 turned sideways: the model turns the same way (a quarter turn, animated).
function turnTo(r) {
  if (r === rot) return; rot = r;
  // Android's rotation is how the picture turned: the R1 itself turned the other way.
  const want = r === 1 ? -Math.PI / 2 : r === 3 ? Math.PI / 2 : 0;
  spinTarget = want;
}
async function state() {
  for (;;) {
    try { const s = await (await fetch('/state?' + q())).json(); drumTarget = s.camera === 'front' ? 0 : s.camera === 'back' ? Math.PI : 1.75; if (typeof s.rot === 'number') turnTo(s.rot); } catch (e) {}
    await new Promise(s => setTimeout(s, 1200));
  }
}

// ?stats: how the live link is doing, in one line at the bottom, for finding what's slow.
async function numbers() {
  const el = document.createElement('div'); el.id = 'stats'; document.body.append(el);
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;font:12px/1.5 ui-monospace,monospace;color:#cfcfc8;background:#000a;padding:4px 8px;border-radius:8px;pointer-events:none';
  let a = null;
  for (;;) {
    await new Promise(r => setTimeout(r, 1000));
    const b = await window.acTunnel.stats().catch(() => null);
    if (!b || b.frames == null) { el.textContent = 'no live link'; a = null; continue; }
    if (a) {
      const n = b.frames - a.frames, heard = b.aOut - a.aOut;
      el.textContent = (b.lost <= a.lost && (b.made != null ? b.made <= 3 : n <= 3 && b.bytes - a.bytes < 12000) ? 'still screen' : n + ' fps' + (b.made != null ? ' (R1 drew ' + b.made + ')' : '') + ', ' + Math.round((b.bytes - a.bytes) * 8 / 1000) + ' kb/s, buffer ' + Math.round((b.wait - a.wait) * 1000 / Math.max(1, b.out - a.out)) + ' ms')
        + ', round trip ' + b.rtt + ' ms, lost ' + Math.max(0, b.lost - a.lost) + (heard > 0 ? ', sound buffer ' + Math.round((b.aWait - a.aWait) * 1000 / heard) + ' ms' : ', sound off') + ', ' + (b.game ? 'game (instant)' : b.held ? 'held ' + b.held + ' ms for the sound' : 'instant') + ', ' + (/relay/.test(b.path) ? 'through a relay' : b.near ? 'straight across' : 'over the internet');
    }
    a = b;
  }
}

let started = false;
function start() {
  if (started) return; started = true;
  build(); frames(); state(); if (/[?&]stats\b/.test(location.search)) numbers();
  document.querySelectorAll('[data-k]').forEach(b => b.onclick = () => key(b.dataset.k));
  // Scroll buttons: one press is one whole swipe on the R1, made by the R1 itself, so the
  // network can't break it up. Held, it keeps going.
  const swipe = way => { const [a, b] = way === 'down' ? [0.74, 0.3] : [0.3, 0.74]; fetch('/tap?x=0.5&y=' + a + '&x2=0.5&y2=' + b + '&ms=170&' + q()); };
  const scroller = (b, way) => {
    let t = 0; const stop = () => { clearInterval(t); t = 0; };
    b.addEventListener('pointerdown', e => { if (e.button) return; stop(); swipe(way); t = setInterval(() => swipe(way), 700); });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave', 'contextmenu']) b.addEventListener(n, stop);
    addEventListener('blur', stop);
    b.addEventListener('click', e => { if (e.detail === 0) swipe(way); });      // from a keyboard
  };
  document.querySelectorAll('[data-s]').forEach(b => scroller(b, b.dataset.s));
  g('txt').addEventListener('keydown', e => { if (e.key === 'Enter' && g('txt').value) { fetch('/type?t=' + encodeURIComponent(g('txt').value) + '&' + q()).then(r => r.text()).then(r => note(r === 'ok' ? 'Typed on the R1.' : 'Tap a text box on the R1 first, then try again.')); g('txt').value = ''; } });
  // Full screen: the R1's screen as large as the window allows, with its buttons down the
  // blank sides (Back, Home and Apps on the left; music and volume on the right).
  const rail = (id, keys) => { const r = g(id); keys.forEach(k => {
    if (k === '-') { r.append(document.createElement('hr')); return; }
    const src = document.querySelector(k.startsWith('#') ? k : k[0] === '^' ? '[data-s="' + k.slice(1) + '"]' : '[data-k="' + k + '"]'); if (!src) return;
    const b = document.createElement('button'); b.innerHTML = src.innerHTML; b.title = src.title;
    if (k[0] === '^') { scroller(b, k.slice(1)); r.append(b); return; }
    b.onclick = () => { src.click(); if (k === '#snd') setTimeout(() => b.classList.toggle('on', src.classList.contains('on')), 300); };
    r.append(b);
  }); };
  rail('railL', ['back', 'home', 'apps', '-', '^up', '^down']);
  rail('railR', ['prev', 'playpause', 'next', '-', 'voldown', 'volup', '#snd']);
  g('full').onclick = async () => { document.body.classList.add('full'); try { const el = document.documentElement; if (el.requestFullscreen) await el.requestFullscreen(); else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen(); } catch (e) {} };
  // Desktop mode: the R1 lays itself out at this screen's size and sends that, full size.
  let desktop = false;
  g('desk').onclick = async () => {
    // The R1 lays out at the space left between the side buttons.
    const W = innerWidth - 152, H = innerHeight;
    const s = Math.min(1, 1280 / Math.max(W, H));
    const w = Math.round(W * s), h = Math.round(H * s);
    try {
      const r = await (await fetch('/desktop?on=1&w=' + w + '&h=' + h + '&' + q())).json();
      desktop = true; for (const el of [g('flat'), g('flatv'), g('flatc')]) { if (!el) continue; el.style.aspectRatio = r.w + ' / ' + r.h; el.style.height = 'auto'; el.style.width = 'calc(100vw - 152px)'; el.style.maxHeight = '100dvh'; }
      g('exit').textContent = 'Stop'; g('exit').title = 'Stop desktop mode';
      g('full').onclick();
    } catch (e) { note("Couldn't start desktop mode."); }
  };
  const leave = () => {
    if (desktop) { desktop = false; fetch('/desktop?on=0&' + q()); g('flat').style.cssText = ''; for (const i of ['flatv', 'flatc']) if (g(i)) g(i).style.cssText = ''; g('exit').textContent = 'Done'; g('exit').title = ''; }
    document.body.classList.remove('full'); if (document.fullscreenElement) document.exitFullscreen(); else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
  };
  g('exit').onclick = leave; document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && !desktop) document.body.classList.remove('full'); });
  // The screen in full screen: the picture (img) or, from anywhere, the live video.
  const flats = [g('flat'), g('flatv'), g('flatc')].filter(Boolean);
  let fd = null;
  // The whole full-screen area follows the finger, not the picture under it: the picture can
  // change layers (video or held) mid-swipe, and a layer that's gone never says the finger lifted.
  const area = g('flatwrap');
  const fp = e => { const r = fd.box; return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  // Where the picture itself is: when its shape isn't quite its box's, there are blank edges.
  const picture = el => {
    const r = el.getBoundingClientRect(), w = el.videoWidth || el.naturalWidth || el.width, h = el.videoHeight || el.naturalHeight || el.height;
    if (!w || !h) return r;
    const k = Math.min(r.width / w, r.height / h);
    return { left: r.left + (r.width - w * k) / 2, top: r.top + (r.height - h * k) / 2, width: w * k, height: h * k };
  };
  area.addEventListener('pointerdown', e => {
    if (!flats.includes(e.target)) return;
    e.preventDefault(); fd = { id: e.pointerId, cx: e.clientX, cy: e.clientY, box: picture(e.target), t: Date.now() }; fd.p = fp(e);
    try { area.setPointerCapture(e.pointerId); } catch (x) {}
    fd.live = finger('d', fd.p);
  });
  const mine = e => fd && fd.id === e.pointerId;
  area.addEventListener('pointermove', e => { if (mine(e) && fd.live && !wobble(fd, e)) move(fp(e).map(in01)); });
  const gone = e => { if (!mine(e)) return; if (fd.live) finger('u', fp(e).map(in01)); fd = null; };
  area.addEventListener('pointercancel', gone); area.addEventListener('lostpointercapture', gone);
  area.addEventListener('pointerup', e => {
    if (!mine(e)) return; const p = wobble(fd, e) ? fd.p : fp(e), f = fd; fd = null;
    if (f.live) { finger('u', p.map(in01)); return; }
    let u = '/tap?x=' + f.p[0].toFixed(4) + '&y=' + f.p[1].toFixed(4) + '&ms=' + Math.min(Math.max(50, Date.now() - f.t), 1500);
    if (Math.hypot(p[0] - f.p[0], p[1] - f.p[1]) > 0.02) u += '&x2=' + p[0].toFixed(4) + '&y2=' + p[1].toFixed(4);
    fetch(u + '&' + q());
  });
  // Files: drop anywhere on the page, or pick them.
  async function send(list) { for (const f of list) { note('Sending ' + f.name + '…'); try { const r = await fetch('/upload?name=' + encodeURIComponent(f.name) + '&type=' + encodeURIComponent(f.type) + '&' + q(), { method: 'POST', body: f }); note(r.ok ? 'Sent ' + f.name + ' to the R1.' : "Couldn't send " + f.name + '.'); } catch (e) { note("Couldn't send " + f.name + '.'); } } }
  ['dragenter', 'dragover'].forEach(t => document.addEventListener(t, e => { e.preventDefault(); document.body.classList.add('drop'); }));
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  document.addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); if (e.dataTransfer.files.length) send(e.dataTransfer.files); });
  import('./files.js' + new URL(import.meta.url).search).then(m => m.addFiles({ q, note })).catch(e => console.error('files', e));
  g('pick').onclick = () => g('files').click(); g('files').onchange = e => send(e.target.files);
  // The R1's sound, played here.
  let ctx = null, stop = null;
  g('snd').onclick = async () => {
    const s = g('snd');
    // From anywhere: the R1 sends its sound as a call instead (compressed, steady).
    if (window.acTunnel) {
      const on = sound = !s.classList.contains('on'); s.classList.toggle('on', on);
      if (player) { window.acTunnel.sound(on); player.muted = !on; player.play().catch(() => {}); } else window.acTunnel.audio(on);
      note(on ? "Playing the R1's sound here." : 'Sound is off here.'); return;
    }
    if (ctx) { stop && stop(); ctx.close(); ctx = null; s.classList.remove('on'); note('Sound is off here.'); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 44100 }); await ctx.resume(); s.classList.add('on'); note("Playing the R1's sound here.");
    let t = ctx.currentTime + 0.25; const ac = new AbortController(); stop = () => ac.abort();
    try {
      const r = await fetch('/audio?' + q(), { signal: ac.signal }); const rd = r.body.getReader(); let left = new Uint8Array(0);
      for (;;) {
        const { value, done } = await rd.read(); if (done || !ctx) break;
        const all = new Uint8Array(left.length + value.length); all.set(left); all.set(value, left.length);
        const n = Math.floor(all.length / 4); left = all.slice(n * 4); if (!n) continue;
        const dv = new DataView(all.buffer, 0, n * 4), b = ctx.createBuffer(2, n, 44100), L = b.getChannelData(0), R = b.getChannelData(1);
        for (let i = 0; i < n; i++) { L[i] = dv.getInt16(i * 4, true) / 32768; R[i] = dv.getInt16(i * 4 + 2, true) / 32768; }
        // Late: start again just ahead. Too far ahead: drop this bit. (Never move back: that
        // played two bits at once, which was the doubled sound.)
        if (t < ctx.currentTime) t = ctx.currentTime + 0.08;
        if (t > ctx.currentTime + 0.6) continue;
        const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(t); t += b.duration;
      }
    } catch (e) {}
  };
}
