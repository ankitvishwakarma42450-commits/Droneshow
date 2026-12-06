/* ============ EDIT THIS PART ============ */
const CONFIG = {
  photo: "images/photo.png",      // apni photo yahan (nahi mili to heart banega)
  text: "Harsh",                  // chehre ke neeche likha naam
  song: "music/song.mp3",         // optional, khali "" = no music
  drones: 4200,                   // dots ki ginti (phone slow ho to 3000 karo)
  cols: 0,                        // 0 = auto detail. Haath se 50-90 bhi daal sakte ho
  zoom: 1,                        // chehra chhota dikhe to 1.3 / 1.6 karo (photo ke beech mein zoom)
  focusX: .5,                     // zoom ke time left/right (0 = left, 1 = right)
  focusY: .4,                     // zoom ke time upar/neeche (0 = upar, 1 = neeche)
  sharpen: 1.2,                   // aankh/hont/naak ubharne ke liye (0 = band, 2 = zyada)
  invert: false                   // true = photo ke andhere hisse pe dots
};
/* ======================================== */

const $ = s => document.querySelector(s);
const cv = $("#c"), ctx = cv.getContext("2d");
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random()*(i+1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const TEXT_W = 700, TEXT_H = 160;
let W, H, dpr, bg, L, portrait, textPts, drones = [];
let running = false, phase = -1, t0 = 0, fw = [], nextFw = 0;

/* ---- Background: sky + stars + city skyline ---- */
function buildBG() {
  bg = document.createElement("canvas"); bg.width = W*dpr; bg.height = H*dpr;
  const g = bg.getContext("2d"); g.scale(dpr, dpr);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#03020a"); sky.addColorStop(.55, "#10071d"); sky.addColorStop(.86, "#4b1d5e"); sky.addColorStop(1, "#1a0b26");
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(255,255,255,${rnd(.15,.7)})`; g.fillRect(rnd(0, W), rnd(0, H*.7), 1.2, 1.2); }
  for (let x = 0; x < W;) {
    const w = rnd(16, 46), h = rnd(.03, .13) * H;
    g.fillStyle = "#07030c"; g.fillRect(x, H - h, w, h);
    for (let wy = H - h + 6; wy < H - 6; wy += 9) for (let wx = x + 4; wx < x + w - 4; wx += 7)
      if (Math.random() < .12) { g.fillStyle = "rgba(255,210,120,.55)"; g.fillRect(wx, wy, 2, 3); }
    x += w + rnd(0, 3);
  }
}
function layout() {
  const bh = Math.min(H*.54, (W*.9) / portrait.aspect), bw = bh * portrait.aspect;
  const tw = Math.min(W*.75, 420), th = tw * TEXT_H / TEXT_W;
  L = { bx:(W-bw)/2, by:H*.06, bw, bh, cx:W/2, cy:H*.36, R:Math.min(W*.34, H*.22), tw, th, tcy:H*.06 + bh + th*.9 };
}
function resize() {
  W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = W*dpr; cv.height = H*dpr; buildBG(); if (portrait) layout();
}
addEventListener("resize", resize);

/* ---- Photo / text -> dot positions (0..1) ---- */
function pointsFromImage(img, cap) {
  const zoom = Math.max(1, CONFIG.zoom), sw = img.width / zoom, sh = img.height / zoom;
  const sx = (img.width - sw) * CONFIG.focusX, sy = (img.height - sh) * CONFIG.focusY, aspect = sw / sh;
  const cols = CONFIG.cols || Math.round(Math.sqrt(cap / .75 * aspect)), rows = Math.round(cols / aspect);
  const cvs = document.createElement("canvas"); cvs.width = cols; cvs.height = rows;
  const x = cvs.getContext("2d", { willReadFrequently: true });
  x.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);
  const d = x.getImageData(0, 0, cols, rows).data, n = cols * rows;
  // 1) brightness nikalo (transparent pixel chhod do)
  const lum = new Float32Array(n), ok = new Uint8Array(n), vals = [];
  for (let k = 0; k < n; k++) {
    let l = .299*d[k*4] + .587*d[k*4+1] + .114*d[k*4+2]; if (CONFIG.invert) l = 255 - l;
    lum[k] = l; ok[k] = d[k*4+3] > 40 ? 1 : 0; if (ok[k]) vals.push(l);
  }
  if (!vals.length) throw new Error("empty image");
  // 2) auto-contrast: sabse andhera/ujala hissa hata ke poora range failao
  vals.sort((p, q) => p - q);
  const lo = vals[Math.floor(vals.length * .05)], hi = vals[Math.floor(vals.length * .98)], span = Math.max(1, hi - lo);
  const v = new Float32Array(n);
  for (let k = 0; k < n; k++) v[k] = Math.pow(clamp((lum[k] - lo) / span), 1.3);
  // 3) unsharp mask: aankh, naak, hont jaise edges ubharte hain
  const out = new Float32Array(n);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    let s = 0, c = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= cols || jj >= rows) continue;
      s += v[jj*cols + ii]; c++;
    }
    const k = j*cols + i; out[k] = clamp(v[k] + CONFIG.sharpen * (v[k] - s / c));
  }
  // 4) dots: roshan jagah bade dot, halki jagah chhote dot, andhere mein dot nahi
  const cells = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j*cols + i; if (ok[k] && out[k] > .18) cells.push([i/(cols-1), j/(rows-1), out[k]]);
  }
  cells.sort((p, q) => q[2] - p[2]);
  return { pts: cells.slice(0, cap).map(c => [c[0], c[1], .45 + .9 * c[2]]), aspect };
}
function heartPoints(cap) {
  const cols = 60, rows = 56, pts = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = i/(cols-1)*2.6 - 1.3, y = 1.4 - j/(rows-1)*2.6;
    if (Math.pow(x*x + y*y - 1, 3) - x*x*y*y*y <= 0) pts.push([i/(cols-1), j/(rows-1)]);
  }
  return { pts: pts.length > cap ? shuffle(pts).slice(0, cap) : pts, aspect: cols / rows };
}
function pointsFromText(txt) {
  const c = document.createElement("canvas"); c.width = TEXT_W; c.height = TEXT_H;
  const g = c.getContext("2d", { willReadFrequently: true });
  let fs = 120, f = s => `800 ${s}px "Arial Black",Arial,sans-serif`;
  g.font = f(fs); const w = g.measureText(txt).width; if (w > 660) { fs *= 660 / w; g.font = f(fs); }
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, TEXT_W/2, TEXT_H/2);
  const d = g.getImageData(0, 0, TEXT_W, TEXT_H).data, pts = [];
  for (let y = 0; y < TEXT_H; y += 7) for (let x = 0; x < TEXT_W; x += 7) if (d[(y*TEXT_W + x)*4 + 3] > 128) pts.push([x/TEXT_W, y/TEXT_H]);
  return pts.length > 600 ? shuffle(pts).slice(0, 600) : pts;
}
function note(msg) { const n = $("#note"); n.textContent = msg; n.classList.remove("hidden"); }
const uniq = a => [...new Set(a)];
function tryImage(list) {
  return new Promise((res, rej) => {
    let i = 0;
    const next = () => {
      if (i >= list.length) return rej();
      const img = new Image(); img.onload = () => res(img); img.onerror = next; img.src = list[i++];
    };
    next();
  });
}
async function loadPhoto(cap) {
  // CONFIG.photo na mile to images/photo.jpg / .jpeg / .png / .webp bhi khud try hota hai
  const list = uniq([CONFIG.photo, ...["jpg", "jpeg", "png", "webp", "JPG", "JPEG", "PNG"].map(e => "images/photo." + e)]);
  let img;
  try { img = await tryImage(list); }
  catch (e) { note("Photo nahi mili. 'images' folder mein photo.jpg naam se rakho. Abhi heart dikha raha hoon."); return heartPoints(cap); }
  try { return pointsFromImage(img, cap); }
  catch (e) { note("Photo padh nahi paya. File double-click se mat kholo, Live Server (ya website link) se kholo. Abhi heart dikha raha hoon."); return heartPoints(cap); }
}

/* ---- Drones ---- */
function makeDrones() {
  const N = CONFIG.drones, P = portrait.pts, T = textPts;
  drones = [];
  for (let i = 0; i < N; i++) {
    const k = (i + .5) / N, a = Math.acos(1 - 2*k), p = Math.PI * (1 + Math.sqrt(5)) * i;
    drones.push({ i, g: i % 4, sx: Math.sin(a)*Math.cos(p), sy: Math.cos(a), sz: Math.sin(a)*Math.sin(p),
      x: 0, y: 0, fx: 0, fy: 0, start: 0, born: 0, dur: 1, kind: "sphere", depth: 0, u: 0, v: 0, pw: 1, w: 1 });
  }
  shuffle([...drones]).forEach((d, n) => {
    if (n < P.length) { d.pk = "portrait"; d.pu = P[n][0]; d.pv = P[n][1]; d.pw = P[n][2] || 1; }
    else if (n < P.length + T.length) { const t = T[n - P.length]; d.pk = "text"; d.pu = t[0]; d.pv = t[1]; d.pw = 1; }
    else { d.pk = "sky"; d.pu = Math.random(); d.pv = rnd(.04, .5); d.pw = 1; }
  });
}
function target(d, now) {
  if (d.kind === "sphere") {
    const a = now*.6, t = .35, ca = Math.cos(a), sa = Math.sin(a);
    const x1 = d.sx*ca + d.sz*sa, z1 = -d.sx*sa + d.sz*ca;
    const y1 = d.sy*Math.cos(t) - z1*Math.sin(t), z2 = d.sy*Math.sin(t) + z1*Math.cos(t);
    const R = L.R * (1 + .02*Math.sin(now*3)), s = 1 + z2*.18;
    d.depth = (z2 + 1) / 2;
    return [L.cx + R*x1*s, L.cy + R*y1*s];
  }
  if (d.kind === "portrait") return [L.bx + d.u*L.bw, L.by + d.v*L.bh];
  if (d.kind === "text") return [W/2 + (d.u - .5)*L.tw, L.tcy + (d.v - .5)*L.th];
  return [d.u*W, d.v*H];
}
function begin() {
  t0 = performance.now()/1000; phase = 0; fw = []; nextFw = 0;
  $("#replay").classList.add("hidden");
  for (const d of drones) {
    d.kind = "sphere"; d.w = 1; d.x = d.fx = rnd(0, W); d.y = d.fy = H * rnd(.84, .9);
    d.start = d.born = t0 + rnd(0, 1.8); d.dur = rnd(2, 2.8);
  }
}
function toPortrait(now) {
  phase = 1;
  for (const d of drones) { d.fx = d.x; d.fy = d.y; d.kind = d.pk; d.u = d.pu; d.v = d.pv; d.w = d.pw; d.start = now + rnd(0, 1.4); d.dur = rnd(2, 3); }
}

/* ---- Fireworks ---- */
function burst() {
  const x = (Math.random() < .5 ? rnd(.06, .26) : rnd(.74, .94)) * W, y = rnd(.08, .5) * H, h = rnd(0, 360);
  for (let k = 0; k < 48; k++) { const a = k/48*6.283, s = rnd(1.2, 3.4); fw.push({ x, y, vx: Math.cos(a)*s, vy: Math.sin(a)*s, l: 1, h }); }
}

/* ---- Main loop ---- */
const PAL = ["#fff1e6", "#ffd9e6", "#ffe9b8", "#e8d9ff"];
function frame(ts) {
  const now = ts / 1000;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = "source-over"; ctx.shadowBlur = 0;
  ctx.drawImage(bg, 0, 0, W, H);
  if (running) {
    const el = now - t0;
    if (phase === 0 && el > 8.5) toPortrait(now);
    if (phase === 1 && el > 14) { phase = 2; $("#replay").classList.remove("hidden"); }
    if (el > 2.5 && now > nextFw) { burst(); nextFw = now + rnd(.7, 1.6); }
    ctx.globalCompositeOperation = "lighter";
    fw = fw.filter(p => p.l > 0);
    for (const p of fw) {
      p.x += p.vx; p.y += p.vy; p.vx *= .985; p.vy = p.vy*.985 + .035; p.l -= .011;
      ctx.fillStyle = `hsla(${p.h},100%,65%,${p.l})`; ctx.fillRect(p.x, p.y, 2, 2);
    }
    for (const d of drones) {
      const [tx, ty] = target(d, now), e = ease(clamp((now - d.start) / d.dur));
      d.x = d.fx + (tx - d.fx)*e; d.y = d.fy + (ty - d.fy)*e;
    }
    const base = clamp(Math.min(W, H) / 400, .9, 2);
    ctx.shadowBlur = 3;
    for (let g = 0; g < 4; g++) {
      ctx.fillStyle = ctx.shadowColor = PAL[g]; ctx.beginPath();
      for (const d of drones) if (d.g === g) {
        const vis = clamp((now - d.born) / .5);
        const tw = (phase === 2 ? .85 + .3*Math.sin(now*3 + d.i) : 1) * (d.kind === "sky" ? .45 : 1);
        const r = (base + (d.kind === "sphere" ? d.depth*.5 : 0)) * vis * tw * (d.kind === "portrait" ? d.w : 1);
        if (r > .05) { ctx.moveTo(d.x + r, d.y); ctx.arc(d.x, d.y, r, 0, 6.283); }
      }
      ctx.fill();
    }
  }
  requestAnimationFrame(frame);
}

/* ---- Start / music / replay ---- */
const bgm = $("#bgm"), muteBtn = $("#mute");
function startMusic() {
  if (!CONFIG.song) return;
  // CONFIG.song na mile to music/song.mp3 / .mpeg / .m4a / .wav / .ogg bhi khud try hota hai
  const list = uniq([CONFIG.song, ...["mp3", "mpeg", "m4a", "wav", "ogg"].map(e => "music/song." + e)]);
  let i = 0;
  const tryNext = () => {
    if (i >= list.length) { note("Song nahi mila. 'music' folder mein song.mp3 naam se rakho."); return; }
    bgm.src = list[i++]; bgm.volume = .6;
    bgm.play().then(() => muteBtn.classList.remove("hidden")).catch(() => {});
  };
  bgm.onerror = tryNext; tryNext();
}
$("#go").addEventListener("click", () => {
  $("#start").classList.add("gone");
  startMusic(); running = true; begin();
});
muteBtn.addEventListener("click", () => { if (bgm.paused) { bgm.play(); muteBtn.textContent = "🔊"; } else { bgm.pause(); muteBtn.textContent = "🔇"; } });
$("#replay").addEventListener("click", begin);

(async () => {
  resize();
  textPts = pointsFromText(CONFIG.text.toUpperCase());
  portrait = await loadPhoto(CONFIG.drones - textPts.length);
  layout(); makeDrones();
  $("#go").disabled = false; $("#go").textContent = "Tap to start ✨";
  requestAnimationFrame(frame);
})();