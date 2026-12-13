'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const HI = '#c6ff4a', INK = '#eef1f6', BLZ = '#ff4d6d', DIM = '#262b36';
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const view = $('#view'), g = view.getContext('2d'), panel = $('#panel'), stage = $('#stage'), cursor = $('#cursor');
let W = 0, H = 0, box = { x: 0, y: 0, w: 1, h: 1 };          // box = the area the visuals live in
let scene = 'me', t = 0, last = 0;
const ptr = { x: 0, y: 0, in: false, down: false };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const wait = ms => new Promise(r => setTimeout(r, ms));

function size() {
  const d = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight; view.width = W * d; view.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
  if (W > 820) { const px = Math.min(470, W * .42); box = { x: px + 16, y: 64, w: W - px - 32, h: H - 222 }; }
  else box = { x: 10, y: 56, w: W - 20, h: (H - 180) * .48 - 6 };
  Object.assign(stage.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
}

/* ---------- drawing helpers ---------- */
function line(a, b, c = INK, w = 2) { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
function dot(p, r, c) { g.fillStyle = c; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); }
function text(s, x, y, c = INK, sz = 12, align = 'left') { g.font = `600 ${sz}px "JetBrains Mono", monospace`; g.fillStyle = c; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); }
function tag(label, x, y, w, h, c = HI) {
  g.strokeStyle = c; g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
  g.font = '600 11px "JetBrains Mono", monospace'; const tw = g.measureText(label).width + 10;
  g.fillStyle = c; g.fillRect(x, y, tw, 17); text(label, x + 5, y + 9, '#000', 11);
}
function grid() {
  g.strokeStyle = '#11141a'; g.lineWidth = 1; g.beginPath();
  for (let x = box.x % 44; x < W; x += 44) { g.moveTo(x, 0); g.lineTo(x, H); }
  for (let y = 0; y < H; y += 44) { g.moveTo(0, y); g.lineTo(W, y); }
  g.stroke();
}

/* ---------- portrait: photo, and the same photo as the machine sees it ---------- */
const photo = new Image(), cut = new Image();
let machine = null, mode = 'auto';
photo.src = 'ajay.jpg'; cut.src = 'cut.webp';
cut.onload = () => {
  const w = 450, h = Math.round(w * cut.height / cut.width);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cut, 0, 0, w, h);
  let out;
  try {
    const src = x.getImageData(0, 0, w, h), d = src.data, L = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) L[i] = (d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11) * (d[i * 4 + 3] / 255);
    out = x.createImageData(w, h);
    for (let y = 1; y < h - 1; y++) for (let i = 1; i < w - 1; i++) {
      const p = y * w + i;
      const gx = L[p - w + 1] + 2 * L[p + 1] + L[p + w + 1] - L[p - w - 1] - 2 * L[p - 1] - L[p + w - 1];
      const gy = L[p + w - 1] + 2 * L[p + w] + L[p + w + 1] - L[p - w - 1] - 2 * L[p - w] - L[p - w + 1];
      const m = Math.min(255, Math.hypot(gx, gy) * 1.1), inside = d[p * 4 + 3] > 120;
      out.data.set([198 * m / 255 + (inside ? 10 : 0), 255 * m / 255 + (inside ? 18 : 0), 74 * m / 255 + (inside ? 8 : 0), inside || m > 60 ? 255 : 0], p * 4);
    }
    x.putImageData(out, 0, 0);
  } catch (e) { /* opened from disk: pixels are not readable, keep the plain cut-out */ }
  machine = document.createElement('canvas'); machine.width = cut.width; machine.height = cut.height;
  const m = machine.getContext('2d'); m.fillStyle = '#050705'; m.fillRect(0, 0, cut.width, cut.height); m.drawImage(c, 0, 0, cut.width, cut.height);
};
function portraitRect() {
  const r = (photo.width || 900) / (photo.height || 1065);
  let h = box.h - 8, w = h * r; if (w > box.w) { w = box.w; h = w / r; }
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}
function mesh(R, alpha, upto) {
  const F = window.FACE; if (!F) return;
  const P = i => [R.x + F.p[i][0] * R.w, R.y + F.p[i][1] * R.h];
  g.globalAlpha = alpha; g.strokeStyle = HI; g.lineWidth = .6; g.beginPath();
  const n = Math.floor(F.e.length / 2 * upto);
  for (let k = 0; k < n; k++) { const a = P(F.e[k * 2]), b = P(F.e[k * 2 + 1]); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
  g.stroke();
  for (let i = 0; i < F.p.length; i += 3) dot(P(i), 1.1, INK);
  g.globalAlpha = 1;
}
let meT = 0;
function drawMe() {
  if (!photo.complete || !photo.width) return;
  const R = portraitRect(), age = (t - meT);
  g.save(); g.beginPath(); g.rect(R.x, R.y, R.w, R.h); g.clip();
  g.drawImage(photo, R.x, R.y, R.w, R.h);
  // how much of the picture, from the top, is shown as the machine sees it
  let k = mode === 'machine' ? 1 : mode === 'human' ? 0 : REDUCED ? 0 : (age < 1.2 ? 0 : age < 2.8 ? (age - 1.2) / 1.6 : age < 4.6 ? 1 : Math.max(0, 1 - (age - 4.6) / 1.4));
  const over = () => { if (machine) g.drawImage(machine, R.x, R.y, R.w, R.h); mesh(R, .75, 1); };
  if (k > 0) {
    g.save(); g.beginPath(); g.rect(R.x, R.y, R.w, R.h * k); g.clip(); over(); g.restore();
    if (k < 1) line([R.x, R.y + R.h * k], [R.x + R.w, R.y + R.h * k], HI, 2);
  }
  const lensOn = ptr.in && k < 1 && ptr.x > R.x && ptr.x < R.x + R.w && ptr.y > R.y && ptr.y < R.y + R.h;
  if (lensOn) {
    const rad = Math.max(54, R.w * .17);
    g.save(); g.beginPath(); g.arc(ptr.x, ptr.y, rad, 0, 7); g.clip(); over(); g.restore();
    g.strokeStyle = HI; g.lineWidth = 2; g.beginPath(); g.arc(ptr.x, ptr.y, rad, 0, 7); g.stroke();
  }
  g.restore();
  const B = [['person: Ajay Krishna', .34, .13, .50, .50, `face mesh: ${window.FACE ? FACE.p.length : 468} landmarks`], ['blazer: interview_ready', .08, .63, .90, .36, 'mood: hire me'], ['books: not him', .01, .24, .31, .27, 'background, ignored']];
  B.forEach(([lab, x, y, w, h, more], i) => {
    if (!REDUCED && age < .25 + i * .3) return;
    const r = [R.x + x * R.w, R.y + y * R.h, w * R.w, h * R.h];
    const hov = ptr.in && ptr.x > r[0] && ptr.x < r[0] + r[2] && ptr.y > r[1] && ptr.y < r[1] + r[3];
    g.globalAlpha = hov ? 1 : .8; tag(hov ? more : lab, ...r, i === 1 ? BLZ : HI); g.globalAlpha = 1;
  });
  if (box.w > 560) text('hover or drag across the photo', R.x + R.w / 2, R.y + R.h - 12, INK, 11, 'center');
}

/* ---------- camera: MediaPipe Pose, loaded only if the visitor says yes ---------- */
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/';
const video = document.createElement('video'); video.muted = true; video.playsInline = true;
const pip = $('#pip'), pc = $('#pipc').getContext('2d');
let cam = false, stream = null, pose = null, body = null, bodyAt = 0, camBusy = false, camToken = 0;
const status = (s, live) => { $('#status').textContent = s; $('#rec').classList.toggle('live', !!live); };
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('load')); }; document.head.append(s); });
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];

function onPose(r) {
  if (!cam) return;
  pc.save(); pc.translate(320, 0); pc.scale(-1, 1); pc.drawImage(r.image, 0, 0, 320, 240); pc.restore();
  const l = r.poseLandmarks;
  if (!l) return;
  body = l.map(p => ({ x: 1 - p.x, y: p.y, v: p.visibility ?? 1 })); bodyAt = performance.now();
  pc.strokeStyle = HI; pc.lineWidth = 2; pc.beginPath();
  for (const [a, b] of BONES) if (body[a].v > .5 && body[b].v > .5) { pc.moveTo(body[a].x * 320, body[a].y * 240); pc.lineTo(body[b].x * 320, body[b].y * 240); }
  pc.stroke();
  const n = body[0], s = Math.abs(body[11].x - body[12].x) * .7 || .12;
  pc.strokeRect((n.x - s / 2) * 320, (n.y - s * .8) * 240, s * 320, s * 1.5 * 240);
}
const seen = () => cam && body && performance.now() - bodyAt < 600;
function camOff(msg) {
  camToken++; cam = false; body = null; pip.hidden = true;
  stream?.getTracks().forEach(x => x.stop()); stream = null;
  $('#camBtn').textContent = 'Camera: off'; $('#camBtn').setAttribute('aria-pressed', 'false');
  status('watching your pointer only'); if (msg) say('result', msg);
}
async function camOn() {
  const my = ++camToken;
  $('#camBtn').textContent = 'Camera: starting';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
    if (my !== camToken) return s.getTracks().forEach(x => x.stop());
    stream = s; video.srcObject = s; await video.play();
    say('tool', 'load_model("pose") · first time takes a few seconds');
    if (!pose) {
      if (!window.Pose) await script(CDN + 'pose.js');
      const p = new window.Pose({ locateFile: f => CDN + f });
      p.setOptions({ modelComplexity: 0, smoothLandmarks: true, minDetectionConfidence: .5, minTrackingConfidence: .5 });
      p.onResults(onPose); await p.initialize(); pose = p;
    }
    if (my !== camToken) return;
    cam = true; pip.hidden = false; $('#camBtn').textContent = 'Camera: on'; $('#camBtn').setAttribute('aria-pressed', 'true');
    status('watching you · video stays in this tab', true);
    say('result', 'I see you. Hold a hand above your head to change scene.');
  } catch (e) {
    if (my !== camToken) return;
    camOff(e.name === 'NotAllowedError' ? 'camera blocked. No problem, your pointer works too.' : 'the camera or model could not start. Your pointer works too.');
  }
}
async function pump() {
  if (!cam || camBusy || video.readyState < 2) return;
  camBusy = true;
  try { await pose.send({ image: video }); } catch (e) { camOff('the vision model stopped. Your pointer works too.'); pose = null; }
  camBusy = false;
}
// a hand held above the head moves to the next scene (not on scenes that use your arms)
let handSince = 0;
function gestureNext() {
  if (!seen() || ['robot', 'ghost', 'ukiyo'].includes(scene)) { handSince = 0; return; }
  const up = [15, 16].some(i => body[i].v > .6 && body[i].y < body[0].y - .08);
  if (!up) { handSince = 0; return; }
  handSince ||= t;
  if (handSince < 0) return;
  const k = (t - handSince) / 1.1;
  text('next scene', box.x + box.w / 2, box.y + 20, HI, 12, 'center');
  g.fillStyle = HI; g.fillRect(box.x + box.w / 2 - 60, box.y + 32, 120 * Math.min(1, k), 4);
  if (k >= 1) { handSince = -1; step(1); }
}

/* ---------- robot ---------- */
const bot = { x: .55, y: .4, tx: .55, ty: .4, held: -1, near: -1, since: 0, src: 'pointer', cmdUntil: 0, q: [] };
let crates = [];
const resetCrates = () => crates = [{ n: 'red', c: BLZ, x: .62 }, { n: 'green', c: HI, x: .76 }, { n: 'white', c: INK, x: .9 }];
resetCrates();
const floorY = () => box.y + box.h - 30;
const reach = () => Math.min(box.w * .46, box.h * .62);
const baseX = () => box.x + box.w * .34;
const toPx = (nx, ny) => [box.x + nx * box.w, box.y + ny * box.h];
function drawRobot() {
  const fy = floorY(), cs = Math.min(34, box.w * .08), L = reach(), bx = baseX(), by = fy - 14;
  if (t > bot.cmdUntil) {
    if (bot.q.length) { const [fn, dur] = bot.q.shift(); fn(); bot.cmdUntil = t + dur; }
    else if (seen() && (body[16].v > .5 || body[15].v > .5)) {
      const h = body[16].v > body[15].v ? body[16] : body[15];
      bot.tx = clamp((h.x - .15) / .7, 0, 1); bot.ty = clamp((h.y - .2) / .7, 0, 1); bot.src = 'your wrist';
    } else if (ptr.in && ptr.x > box.x && ptr.y > box.y && ptr.y < box.y + box.h) {
      bot.tx = (ptr.x - box.x) / box.w; bot.ty = (ptr.y - box.y) / box.h; bot.src = 'your pointer';
    }
  }
  // keep the target reachable
  let [tx, ty] = toPx(bot.tx, bot.ty); ty = Math.min(ty, fy - cs / 2);
  const d0 = Math.hypot(tx - bx, ty - by) || 1, d = clamp(d0, L * .25, L * 1.98);
  tx = bx + (tx - bx) / d0 * d; ty = Math.min(by + (ty - by) / d0 * d, fy - cs / 2);
  bot.x = lerp(bot.x, (tx - box.x) / box.w, .16); bot.y = lerp(bot.y, (ty - box.y) / box.h, .16);
  const [ex, ey] = toPx(bot.x, bot.y);
  const dd = clamp(Math.hypot(ex - bx, ey - by), 1, L * 1.999), a = Math.atan2(ey - by, ex - bx), off = Math.acos(dd / (2 * L));
  const side = ex >= bx ? -1 : 1, jx = bx + L * Math.cos(a + side * off), jy = by + L * Math.sin(a + side * off);
  // with a camera or pointer: hover a crate to pick it up, lower it elsewhere to put it down
  if (bot.src === 'your wrist') {
    const i = crates.findIndex((c, k) => k !== bot.held && Math.hypot(box.x + c.x * box.w - ex, fy - cs / 2 - ey) < cs);
    const want = bot.held < 0 ? i : (ey > fy - cs ? 9 : -1);
    if (want !== bot.near) { bot.near = want; bot.since = t; }
    else if (want >= 0 && t - bot.since > .6) { bot.held < 0 ? grab(i) : drop(); bot.near = -1; }
  }
  line([box.x, fy], [box.x + box.w, fy], '#3a4150', 2);
  g.save(); g.beginPath(); g.rect(box.x, box.y, box.w, box.h); g.clip(); g.setLineDash([4, 6]); g.strokeStyle = DIM; g.beginPath(); g.arc(bx, by, L * 1.98, Math.PI, 0); g.stroke(); g.restore();
  crates.forEach((c, i) => {
    if (i === bot.held) { c.x = (ex - box.x) / box.w; }
    const x = box.x + c.x * box.w, y = i === bot.held ? ey + 8 : fy - cs;
    g.fillStyle = c.c; g.fillRect(x - cs / 2, y, cs, cs); tag(c.n, x - cs / 2 - 3, y - 3, cs + 6, cs + 6, c.c);
  });
  g.fillStyle = '#3a4150'; g.fillRect(bx - 34, fy - 14, 68, 14);
  line([bx, by], [jx, jy], INK, 16); line([jx, jy], [ex, ey], INK, 11);
  dot([bx, by], 12, HI); dot([jx, jy], 10, HI); dot([ex, ey], 7, HI);
  line([ex - 9, ey + 2], [ex - 9, ey + 15], HI, 3); line([ex + 9, ey + 2], [ex + 9, ey + 15], HI, 3);
  text(`following: ${bot.q.length || t < bot.cmdUntil ? 'your command' : bot.src}`, box.x + 8, box.y + 12, HI, 11);
  text(`target  x ${(bot.x * 1000 | 0)}  y ${((1 - bot.y) * 1000 | 0)}`, box.x + 8, box.y + 28, '#98a0af', 11);
}
const grab = i => { if (i >= 0) { bot.held = i; say('tool', `gripper.close() · ${crates[i].n} crate`); } };
const drop = () => { if (bot.held < 0) return; const c = crates[bot.held]; c.x = clamp(c.x, .04, .96); say('tool', `gripper.open() · ${c.n} crate placed`); bot.held = -1; };
function command(s) {
  s = s.toLowerCase();
  const i = crates.findIndex(c => s.includes(c.n));
  const to = /left/.test(s) ? .1 : /right/.test(s) ? .9 : /middle|centre|center/.test(s) ? .5 : null;
  const go = (x, y) => [() => { bot.tx = x; bot.ty = y; }, .7];
  if (/reset/.test(s)) { bot.held = -1; bot.q = []; resetCrates(); return say('result', 'crates reset.'); }
  if (i < 0 && to === null && !/drop|release|wave/.test(s)) return say('result', 'try "put the red crate on the left", "grab green" or "drop".');
  bot.q = []; bot.cmdUntil = 0; const fy = 1 - 48 / box.h;
  if (/wave/.test(s)) bot.q = [go(.2, .15), go(.6, .15), go(.2, .15), go(.6, .15)];
  else {
    if (i >= 0 && bot.held !== i) { if (bot.held >= 0) drop(); bot.q.push(go(crates[i].x, .4), go(crates[i].x, fy), [() => grab(i), .4], go(crates[i].x, .35)); }
    if (to !== null) bot.q.push(go(to, .35), go(to, fy), [drop, .4], go(to, .4));
    else if (/drop|release/.test(s)) bot.q.push([drop, .3]);
  }
  say('thought', `parsed "${s}" into ${bot.q.length} motion steps`);
}

/* ---------- ghostcam ---------- */
const ghost = { act: '', until: 0 };
function figure(cx, cy, s, P, col = INK, face = true) {
  const at = p => [cx + p[0] * s, cy + p[1] * s];
  for (const [a, b] of [['ls', 'rs'], ['ls', 'le'], ['le', 'lw'], ['rs', 're'], ['re', 'rw'], ['ls', 'lh'], ['rs', 'rh'], ['lh', 'rh'], ['lh', 'lk'], ['lk', 'la'], ['rh', 'rk'], ['rk', 'ra']]) line(at(P[a]), at(P[b]), col, Math.max(3, s * .045));
  const h = at(P.hd), r = s * .2;
  g.fillStyle = '#07080a'; g.strokeStyle = col; g.lineWidth = Math.max(3, s * .045); g.beginPath(); g.arc(h[0], h[1], r, 0, 7); g.fill(); g.stroke();
  if (!face) return;
  const lx = clamp((ptr.x - h[0]) / 300, -1, 1) * r * .12, ly = clamp((ptr.y - h[1]) / 300, -1, 1) * r * .12, blink = t % 3.6 < .14;
  for (const e of [-1, 1]) blink ? line([h[0] + e * r * .38 - 4, h[1] - r * .12], [h[0] + e * r * .38 + 4, h[1] - r * .12], HI, 2) : dot([h[0] + e * r * .38 + lx, h[1] - r * .12 + ly], Math.max(2, r * .11), HI);
  g.strokeStyle = HI; g.lineWidth = 2.5; g.beginPath();
  ghost.act === 'surprised' ? g.arc(h[0], h[1] + r * .4, r * .18, 0, 7) : g.arc(h[0], h[1] + r * .15, r * .45, .25, Math.PI - .25);
  g.stroke();
}
const rest = () => ({ hd: [0, -.95], ls: [-.25, -.65], rs: [.25, -.65], le: [-.42, -.3], re: [.42, -.3], lw: [-.48, .05], rw: [.48, .05], lh: [-.16, .05], rh: [.16, .05], lk: [-.2, .48], rk: [.2, .48], la: [-.24, .92], ra: [.24, .92] });
function drawGhost() {
  const s = Math.min(box.h * .4, box.w * .3), cx = box.x + box.w / 2, cy = box.y + box.h * .54;
  if (t > ghost.until) ghost.act = '';
  let P = rest(), real = false;
  if (seen() && body[11].v > .5 && body[12].v > .5) {
    const B = body, mx = (B[11].x + B[12].x) / 2, my = (B[11].y + B[12].y) / 2, sw = Math.hypot((B[11].x - B[12].x) * 4, (B[11].y - B[12].y) * 3) || .6;
    // shoulder width sets the scale, so it works near or far from the camera
    const m = i => [(B[i].x - mx) * 4 / sw * .52, (B[i].y - my) * 3 / sw * .52 - .65];
    const L = B[11].x < B[12].x ? [11, 13, 15, 23, 25, 27] : [12, 14, 16, 24, 26, 28], R = L.map(i => i % 2 ? i + 1 : i - 1);
    [['ls', 'le', 'lw', 'lh', 'lk', 'la'], ['rs', 're', 'rw', 'rh', 'rk', 'ra']].forEach((names, side) => (side ? R : L).forEach((i, k) => { if (B[i].v > .45) P[names[k]] = m(i); }));
    P.hd = m(0); real = true;
  } else {
    const w = Math.sin(t * 1.8) * .03; P.hd[1] += w; P.ls[1] += w; P.rs[1] += w;
    if (ptr.in && ptr.y > box.y && ptr.y < box.y + box.h && ptr.x > box.x) {
      const q = [clamp((ptr.x - cx) / s, -1.1, 1.1), clamp((ptr.y - cy) / s, -1.6, .6)], k = q[0] < 0 ? ['l'] : ['r'];
      P[k + 'w'] = q; P[k + 'e'] = [(P[k + 's'][0] + q[0]) / 2 + (q[0] < 0 ? -.1 : .1), (P[k + 's'][1] + q[1]) / 2 + .15];
    }
  }
  let jy = 0;
  if (ghost.act === 'wave') { P.re = [.6, -.75]; P.rw = [.65 + Math.sin(t * 12) * .2, -1.2]; }
  if (ghost.act === 'dance') { const k = Math.sin(t * 8); P.le = [-.55, -.65 - k * .2]; P.lw = [-.75, -.9 - k * .35]; P.re = [.55, -.65 + k * .2]; P.rw = [.75, -.9 + k * .35]; P.lk = [-.3 - k * .08, .45]; P.rk = [.3 - k * .08, .45]; }
  if (ghost.act === 'jump') jy = -Math.abs(Math.sin(t * 7)) * .3;
  if (ghost.act === 'surprised') { P.lw = [-.55, -1.05]; P.rw = [.55, -1.05]; P.le = [-.6, -.55]; P.re = [.6, -.55]; }
  line([box.x + box.w * .1, cy + s * .97], [box.x + box.w * .9, cy + s * .97], DIM, 2);
  figure(cx, cy + jy * s, s, P, INK);
  tag(real ? 'puppet: you' : cam ? 'step back so I see your shoulders' : 'puppet: idle · follows pointer', cx - s * .85, cy - s * 1.3, s * 1.7, s * 2.35);
}

/* ---------- ukiyo runner ---------- */
const run = { y: 0, vy: 0, duck: 0, obs: [], next: 1, score: 0, hits: 0, flash: 0, base: null };
const jump = () => { if (run.y === 0) run.vy = 3.4; };
const duck = () => { run.duck = t + .8; };
function drawRunner(dt) {
  const fy = box.y + box.h * .84, s = Math.min(box.h * .2, box.w * .14), px = box.x + box.w * .18;
  let ducking = t < run.duck;
  if (seen() && body[0].v > .5) {
    const y = body[0].y; run.base ??= y;
    if (y < run.base - .07) jump(); else if (y > run.base + .09) ducking = true; else run.base = lerp(run.base, y, .03);
  }
  run.y += run.vy * dt; run.vy -= 9.5 * dt; if (run.y <= 0) { run.y = 0; run.vy = 0; }
  if ((run.next -= dt) <= 0) { run.obs.push({ x: 1.05, high: Math.random() < .45, done: false }); run.next = 1.7 + Math.random(); }
  line([box.x, fy], [box.x + box.w, fy], '#3a4150', 2);
  for (let i = 0; i < 7; i++) { const x = box.x + ((i * box.w / 7 - t * box.w * .34) % box.w + box.w) % box.w; line([x, fy + 8], [x - 14, fy + 18], DIM, 2); }
  for (const o of run.obs) {
    o.x -= dt * .34;
    const x = box.x + o.x * box.w, ob = o.high ? [x - s * .25, fy - s * 2.5, s * .5, s * 1.25] : [x - s * .22, fy - s * .6, s * .44, s * .6];
    g.fillStyle = o.high ? BLZ : HI; g.globalAlpha = .85; g.fillRect(...ob); g.globalAlpha = 1;
    text(o.high ? 'duck' : 'jump', x, ob[1] - 10, o.high ? BLZ : HI, 11, 'center');
    if (!o.done && x < px) { o.done = true; const ok = o.high ? ducking : run.y > .2; ok ? run.score++ : (run.hits++, run.flash = t + .3); }
  }
  run.obs = run.obs.filter(o => o.x > -.1);
  const c = Math.sin(t * 13), P = rest();
  P.lk = [-.2 + c * .25, .45]; P.la = [-.25 + c * .45, .85 - Math.max(0, c) * .25]; P.rk = [.2 - c * .25, .45]; P.ra = [.25 - c * .45, .85 - Math.max(0, -c) * .25];
  P.lw = [-.45 - c * .25, -.15]; P.rw = [.45 + c * .25, -.15];
  if (run.y > 0) { P.lk = [-.3, .3]; P.la = [-.15, .6]; P.rk = [.3, .3]; P.ra = [.15, .6]; P.lw = [-.5, -1.1]; P.rw = [.5, -1.1]; }
  if (ducking) { for (const k of ['hd', 'ls', 'rs', 'le', 're', 'lw', 'rw']) P[k][1] += .55; P.lh[1] += .4; P.rh[1] += .4; P.lk = [-.5, .6]; P.rk = [.5, .6]; }
  figure(px, fy - s * .95 - run.y * s * 1.6, s, P, t < run.flash ? BLZ : INK, false);
  text(`cleared ${run.score}   bumped ${run.hits}`, box.x + box.w - 8, box.y + 12, HI, 12, 'right');
  text(seen() ? 'controller: your body' : 'controller: ↑ ↓ keys or buttons', box.x + 8, box.y + box.h - 10, '#98a0af', 11);
}

/* ---------- experience: a drone flies the route ---------- */
const drone = { x: .5, y: .4, trail: [] };
function drawDrone() {
  const pts = [[.14, .74, 'college', 'Easwari · B.E.'], [.38, .42, 'drone club', 'joint secretary'], [.6, .66, 'SAE ADDC', 'heavy-lift UAV'], [.84, .28, 'ABB CoE', 'research intern']].map(([x, y, a, b]) => [...toPx(x, y), a, b]);
  g.setLineDash([5, 7]); for (let i = 1; i < pts.length; i++) line(pts[i - 1], pts[i], '#3a4150', 1.5); g.setLineDash([]);
  const i = Math.floor(t / 2.6) % 4, inB = ptr.in && ptr.x > box.x && ptr.y > box.y && ptr.y < box.y + box.h;
  const goal = inB ? [(ptr.x - box.x) / box.w, (ptr.y - box.y) / box.h] : [(pts[i][0] - box.x) / box.w, (pts[i][1] - box.y) / box.h - .16];
  const vx = goal[0] - drone.x; drone.x += vx * .04; drone.y += (goal[1] - drone.y) * .04;
  const [x, y] = toPx(drone.x, drone.y + Math.sin(t * 3) * .008), r = Math.min(46, box.w * .09), tilt = clamp(vx, -.3, .3);
  drone.trail.push([x, y]); if (drone.trail.length > 40) drone.trail.shift();
  drone.trail.forEach((p, k) => dot(p, 1.5, `rgba(198,255,74,${k / 60})`));
  pts.forEach(([px, py, a, b], k) => { const on = Math.hypot(px - x, py - y) < r * 3; tag(a, px - 42, py - 14, 84, 30, on ? HI : '#5a6272'); text(b, px, py + 28, on ? INK : '#98a0af', 11, 'center'); });
  g.save(); g.translate(x, y); g.rotate(tilt);
  line([-r, 0], [r, 0], INK, 5); g.fillStyle = INK; g.fillRect(-r * .3, -7, r * .6, 16); dot([0, 4], 4, BLZ);
  for (const e of [-1, 1]) { line([e * r, 0], [e * r, -9], INK, 4); const w = r * .55 * Math.abs(Math.cos(t * 31 + e)); line([e * r - w, -10], [e * r + w, -10], HI, 2.5); line([e * r * .25, 9], [e * r * .4, 20], INK, 3); }
  g.restore();
}

/* ---------- skills: every one points at the work that proves it ---------- */
const PROOF = { 'Python': ['Robot bridge', 'GhostCam', 'UKiyo', 'ABB internship'], 'JavaScript': ['Stelee'], 'Tool calling': ['Stelee'], 'LLM agents': ['Stelee', 'Robot bridge'], 'MediaPipe': ['GhostCam', 'UKiyo'], 'OpenCV': ['GhostCam', 'UKiyo', 'ABB internship'], 'ONNX Runtime': ['Stelee'], 'Tesseract OCR': ['Stelee'], 'Chrome DevTools': ['Stelee'], 'Ollama': ['Stelee'], 'RobotStudio': ['Robot bridge', 'ABB internship'], 'RAPID': ['ABB internship'], 'TCP sockets': ['ABB internship'], 'Web Services': ['Robot bridge'], 'PySide6': ['GhostCam'] };
const chips = Object.keys(PROOF).map((n, i) => ({ n, x: .12 + (i % 3) * .34 + (i % 2) * .04, y: .08 + Math.floor(i / 3) * .2, ph: i * 1.7, r: null }));
let skill = 'Python';
function drawSkills() {
  for (const c of chips) {
    g.font = '600 12px "JetBrains Mono", monospace';
    const w = g.measureText(c.n).width + 16, h = box.h < 340 ? 22 : 34;
    const x = clamp(box.x + c.x * box.w + Math.sin(t * .7 + c.ph) * 8 - w / 2, box.x + 2, box.x + box.w - w - 2);
    const y = box.y + c.y * (box.h - 30) + Math.cos(t * .9 + c.ph) * (box.h < 340 ? 2 : 6);
    c.r = [x, y, w, h];
    const on = skill === c.n, rel = PROOF[c.n].some(p => PROOF[skill].includes(p));
    g.globalAlpha = on ? 1 : rel ? .85 : .35;
    g.strokeStyle = HI; g.lineWidth = on ? 2.5 : 1; g.strokeRect(x, y, w, h);
    if (on) { g.fillStyle = HI; g.fillRect(x, y, w, h); }
    text(c.n, x + w / 2, y + h / 2, on ? '#000' : INK, 12, 'center');
    g.globalAlpha = 1;
  }
}
function pickSkill(n) {
  skill = n; const el = $('#proof'); if (!el) return;
  el.textContent = ''; const b = document.createElement('b'); b.textContent = n; el.append(b, ' → ' + PROOF[n].join(', '));
}

/* ---------- scenes ---------- */
const chipsRow = a => `<div class="row">${a.map(([l, v]) => `<button type="button" data-do="${v}">${l}</button>`).join('')}</div>`;
const SCENES = {
  me: { tab: 'Me', draw: drawMe, html: `<p class="k">subject_01 · Chennai</p><h2>Ajay Krishna</h2><p>I build AI that <b>sees</b> and <b>acts</b>: LLM agents, real-time computer vision and privacy-preserving on-device ML.</p><p class="sub">Robotics &amp; Automation student, looking for an AI/ML Engineer internship. This whole site is how a machine might look at me.</p>${chipsRow([['Human view', 'human'], ['Machine view', 'machine'], ['Show me Stelee →', 'go:stelee']])}` },
  stelee: { tab: 'Stelee', draw: null, html: `<p class="k">co-built · open source · Apache 2.0</p><h2>Stelee</h2><p>An AI browser agent for Chrome. Local or cloud LLMs across 6 providers drive the page with native tool calling and a JSON fallback.</p><ul><li>Sees numbered interactive elements from the DevTools Protocol snapshot and accessibility tree, including iframes and shadow DOM</li><li>Masks 11 categories of sensitive data on-device before any prompt is sent</li><li>ONNX face blur and OCR blackout for screenshots; 4 safety controls; automated tests</li></ul><p class="sub">Drag the slider: left is you, right is what the model gets. Type your own fake data.</p><div class="row"><button type="button" data-do="fill">Let the agent fill the form</button><button type="button" data-do="url:https://github.com/Alta-04/Stelee">Code ↗</button></div>` },
  robot: { tab: 'Robot', draw: drawRobot, html: `<p class="k">LLM → industrial robot</p><h2>Talk to the arm</h2><p>I built a Python bridge that turns natural-language LLM prompts into ABB robot commands through Robot Web Services, run in RobotStudio.</p><p>During my ABB internship I also drove an IRB 120 with hand gestures. Turn the camera on and this toy arm follows <b>your</b> wrist.</p><p class="sub">Toy version: commands are parsed by a script here, not an LLM. Type one below, or try:</p>${chipsRow([['red → left', 'cmd:put the red crate on the left'], ['green → middle', 'cmd:put the green crate in the middle'], ['wave', 'cmd:wave'], ['reset', 'cmd:reset']])}` },
  ghost: { tab: 'GhostCam', draw: drawGhost, html: `<p class="k">real-time avatar overlay</p><h2>GhostCam</h2><p>A macOS app I created: your webcam face and pose drive a live stickman for OBS streaming, with 38 expression and action animations, fully on-device.</p><ul><li>Python, MediaPipe blendshapes, OpenCV, NumPy, PySide6</li></ul><p class="sub">Camera on: the stickman is you. Camera off: move your pointer. A few sample animations:</p>${chipsRow([['wave', 'act:wave'], ['dance', 'act:dance'], ['jump', 'act:jump'], ['surprised', 'act:surprised']])}` },
  ukiyo: { tab: 'UKiyo', draw: drawRunner, html: `<p class="k">co-developed · webcam game controller</p><h2>UKiyo</h2><p>Your body is the gamepad. A webcam feed becomes full-body motion and gesture input, demonstrated with Minecraft, a Pygame runner and a Godot game.</p><ul><li>Python, MediaPipe, OpenCV</li></ul><p class="sub">This is a small browser remake of the idea. Camera on: jump and crouch for real (stay still for a second first).</p>${chipsRow([['↑ jump', 'jump'], ['↓ duck', 'duck']])}` },
  log: { tab: 'Experience', draw: drawDrone, html: `<p class="k">memory log</p><h2>Where I've been</h2><p><b>Research Intern, ABB Centre of Excellence</b><br><span class="sub">Easwari Engineering College · May – Sep 2026</span></p><ul><li>Real-time hand-gesture control of an ABB IRB 120: OpenCV and cvzone tracking streamed over my own TCP socket server to RAPID</li><li>Fixed socket and VM networking problems to get live, low-latency response</li></ul><p><b>Technical Support Consultant, Rosh AI</b> <span class="sub">· 2026</span><br>Set up and calibrated an ABB GoFa cobot on site over 5 days for an AI-driven inspection application.</p><p><b>Drones</b><br>National-level SAE ADDC with a custom heavy-lift UAV. As Drone Club Joint Secretary, ran a workshop and demos for 50+ first-years.</p><p class="sub">B.E. Robotics and Automation, CGPA 8.55 (through sem 4), expected June 2028.</p>` },
  skills: { tab: 'Skills', draw: drawSkills, html: `<p class="k">claims, with evidence</p><h2>Skills</h2><p>Tap any skill to see where I used it.</p><p id="proof" style="min-height:3.2em;color:var(--hi)"></p><p class="sub">Also: Java, Dart, SQL, Flutter, Git, REST APIs, prompt engineering, structured outputs, cvzone, NumPy, LM Studio, OpenAI, Anthropic and Gemini APIs, ROS (basics), Node.js testing.<br>Speaks English, Tamil and some Hindi.</p>` },
  hire: { tab: 'Hire', draw: drawMe, html: `<p class="k">next_action</p><h2>Hire the subject.</h2><p>I want to build LLM, computer vision and agent systems as an AI/ML Engineer Intern.</p><a class="big" href="mailto:ajay.krishna.dev@outlook.com">ajay.krishna.dev@outlook.com</a><a class="big" href="https://github.com/ajaykrishnad" target="_blank" rel="noopener">github.com/ajaykrishnad ↗</a><a class="big" href="https://linkedin.com/in/ajaykrishna06" target="_blank" rel="noopener">linkedin.com/in/ajaykrishna06 ↗</a>${chipsRow([['Printable version', 'facts']])}` }
};
const ORDER = Object.keys(SCENES);

/* ---------- Stelee stage ---------- */
const FIELDS = [['name', 'Name', 'Priya Sample', '[NAME]'], ['email', 'Email', 'priya@example.com', '[EMAIL]'], ['card', 'Card', '4111 1111 1111 1111', '[CARD]'], ['aad', 'Aadhaar', '0000 0000 0000', '[AADHAAR]'], ['key', 'API key', 'sk-demo-not-a-real-key', '[API_KEY]']];
function buildStelee() {
  const layer = (model) => `<div class="layer${model ? ' model' : ''}"><div class="bar"><span>checkout.example</span><span>${model ? 'what the model sees' : ''}</span></div><div class="who"><i></i><span>Profile photo${model ? ': blurred' : ''}</span></div>${FIELDS.map(([id, l, v], i) => `<label class="f" data-f="${id}"><small>[${i + 1}] ${l}</small>${model ? `<output></output>` : `<input value="${v}" aria-label="${l}" spellcheck="false">`}</label>`).join('')}</div>`;
  stage.innerHTML = `<div class="br"><div class="win">${layer(false)}${layer(true)}<div class="split"></div><input type="range" min="0" max="100" value="50" aria-label="Compare your view and the model's view"></div></div>`;
  const win = stage.querySelector('.win'), ins = [...stage.querySelectorAll('input:not([type=range])')], outs = [...stage.querySelectorAll('output')];
  const sync = () => ins.forEach((e, i) => outs[i].textContent = e.value ? FIELDS[i][3] : '');
  ins.forEach(e => e.addEventListener('input', sync)); sync();
  stage.querySelector('[type=range]').addEventListener('input', e => win.style.setProperty('--cut', e.target.value + '%'));
}
let filling = false;
async function fill() {
  if (filling || scene !== 'stelee') return; filling = true;
  const ins = [...stage.querySelectorAll('input:not([type=range])')], range = stage.querySelector('[type=range]');
  ins.forEach(e => { e.value = ''; e.dispatchEvent(new Event('input')); });
  say('thought', 'fill the form using placeholders only');
  for (let i = 0; i < ins.length && ins[i].isConnected; i++) {
    const f = ins[i].closest('.f'); await point(f, .55); f.classList.add('hot');
    say('tool', `type(element ${i + 1}, "${FIELDS[i][3]}")`);
    ins[i].value = FIELDS[i][2]; ins[i].dispatchEvent(new Event('input')); await wait(350); f.classList.remove('hot');
  }
  if (range.isConnected) say('result', 'form filled. The model only ever handled placeholders.');
  cursor.classList.remove('on'); filling = false;
}

/* ---------- agent ---------- */
function say(k, v) {
  const d = document.createElement('div'), b = document.createElement('b'); b.textContent = k + ': '; d.append(b, v);
  const log = $('#log'); log.append(d); while (log.children.length > 3) log.firstChild.remove();
}
async function point(el, fx = .5) {
  const r = el.getBoundingClientRect();
  cursor.classList.add('on'); cursor.style.transform = `translate(${r.left + r.width * fx}px,${r.top + r.height * .5}px)`;
  await wait(REDUCED ? 0 : 500);
}
function go(id, quiet) {
  if (!SCENES[id]) return;
  scene = id; meT = t; mode = 'auto'; bot.q = []; run.base = null;
  panel.innerHTML = `<div>${SCENES[id].html}</div>`; panel.scrollTop = 0;
  stage.innerHTML = ''; if (id === 'stelee') buildStelee();
  if (id === 'skills') pickSkill(skill);
  if (id === 'hire') mode = 'machine';
  $$('#rail button').forEach(b => { const on = b.dataset.s === id; b.setAttribute('aria-current', on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  history.replaceState(null, '', '#' + id);
  if (!quiet) say('tool', `look_at("${id}")`);
}
const step = d => go(ORDER[(ORDER.indexOf(scene) + d + ORDER.length) % ORDER.length]);
const INTENT = [
  [/weak/i, null, 'searching for weaknesses… request timed out.'],
  [/stelee|privacy|browser|agent|best|llm/i, 'stelee', 'Stelee: a browser agent that keeps your secrets on your device.'],
  [/robot|arm|abb|rapid/i, 'robot', 'yes, he makes robots listen. Try the arm.'],
  [/ghost|stick|avatar/i, 'ghost', 'meet the stickman.'],
  [/ukiyo|game|gesture|play/i, 'ukiyo', 'your body is now the controller.'],
  [/drone|uav|experience|intern|work|educat|college|cgpa|degree/i, 'log', 'retrieving the memory log.'],
  [/skill|stack|python|tool|tech/i, 'skills', 'listing claims with evidence.'],
  [/hire|contact|mail|reach|linkedin|github/i, 'hire', 'excellent decision.'],
  [/vision|camera|see|cv\b/i, 'ghost', 'vision work: GhostCam, then UKiyo and the ABB gesture control.'],
  [/who|about|ajay|home|face/i, 'me', 'that is him.']
];
let turn = 0;
async function ask(q) {
  q = q.trim(); if (!q) return; const me = ++turn;
  if (scene === 'robot' && /crate|red|green|white|grab|drop|release|wave|reset|left|right|middle/i.test(q)) return command(q);
  const hit = INTENT.find(r => r[0].test(q));
  say('thought', `visitor asks "${q}"`);
  if (!hit) return say('result', 'outside my script. Ask about projects, robots, skills or experience, or email him.');
  if (hit[1]) {
    const b = $(`#rail [data-s="${hit[1]}"]`); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); await point(b);
    if (me !== turn) return; go(hit[1]); await wait(250); cursor.classList.remove('on');
  }
  if (me === turn) say('result', hit[2]);
}
function act(v) {
  if (v === 'human' || v === 'machine') mode = v;
  else if (v === 'facts') facts(true);
  else if (v === 'fill') fill();
  else if (v === 'jump') jump();
  else if (v === 'duck') duck();
  else if (v.startsWith('go:')) go(v.slice(3));
  else if (v.startsWith('cmd:')) command(v.slice(4));
  else if (v.startsWith('act:')) { ghost.act = v.slice(4); ghost.until = t + 3; }
  else if (v.startsWith('url:')) window.open(v.slice(4), '_blank', 'noopener');
}
function facts(on) { document.body.classList.toggle('facts', on); if (on && cam) camOff(); scrollTo(0, 0); }

/* ---------- wiring ---------- */
$('#rail').innerHTML = ORDER.map(id => `<button type="button" data-s="${id}">${SCENES[id].tab}</button>`).join('');
document.addEventListener('click', e => {
  const s = e.target.closest('[data-s]'); if (s) return go(s.dataset.s);
  const d = e.target.closest('[data-do]'); if (d) return act(d.dataset.do);
  if (e.target.closest('[data-facts]')) facts(true);
  if (e.target.closest('[data-back]')) facts(false);
});
$('#cmd').addEventListener('submit', e => { e.preventDefault(); ask($('#q').value); $('#q').value = ''; });
$('#camBtn').addEventListener('click', () => cam || stream ? camOff() : camOn());
const boot = $('#boot');
const start = withCam => { boot.hidden = true; meT = t; say('agent', 'scanning subject… he looks employable.'); if (withCam) camOn(); };
$('#yes').addEventListener('click', () => start(true));
$('#no').addEventListener('click', () => start(false));
const move = e => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.in = true; };
let swipe = null;
view.addEventListener('pointermove', move);
view.addEventListener('pointerdown', e => {
  move(e); swipe = [e.clientX, e.clientY];
  if (scene === 'skills') { const c = chips.find(c => c.r && e.clientX >= c.r[0] && e.clientX <= c.r[0] + c.r[2] && e.clientY >= c.r[1] && e.clientY <= c.r[1] + c.r[3]); if (c) pickSkill(c.n); }
});
view.addEventListener('pointerup', e => {
  if (!swipe) return; const dx = e.clientX - swipe[0], dy = e.clientY - swipe[1]; swipe = null;
  if (scene === 'ukiyo' && Math.abs(dy) > 30) return dy < 0 ? jump() : duck();
  if (scene === 'ukiyo' && Math.abs(dx) < 10) return jump();
  // swipe to change scene, except where dragging already does something
  if (e.pointerType === 'touch' && Math.abs(dx) > 70 && Math.abs(dy) < 50 && !['me', 'robot', 'ghost', 'log'].includes(scene)) step(dx < 0 ? 1 : -1);
});
view.addEventListener('pointerleave', () => ptr.in = false);
addEventListener('keydown', e => {
  if (e.target.closest('input') || !boot.hidden || document.body.classList.contains('facts')) return;
  if (e.key === 'ArrowRight') step(1);
  else if (e.key === 'ArrowLeft') step(-1);
  else if (scene === 'ukiyo' && (e.key === 'ArrowUp' || e.key === ' ' && !e.target.closest('button'))) { e.preventDefault(); jump(); }
  else if (scene === 'ukiyo' && e.key === 'ArrowDown') { e.preventDefault(); duck(); }
});
addEventListener('resize', size);
document.addEventListener('visibilitychange', () => { if (document.hidden && cam) camOff('camera turned off while you were away.'); });

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; t += dt;
  if (document.body.classList.contains('facts')) return;
  pump();
  g.clearRect(0, 0, W, H); grid();
  SCENES[scene].draw?.(dt);
  gestureNext();
}
size();
go(location.hash.slice(1) in SCENES ? location.hash.slice(1) : 'me', true);
requestAnimationFrame(frame);
