import * as THREE from "./vendor/three.module.min.js";
import { WORLDS, LEVELS, MOD_INFO, ENDLESS, DIFFICULTY } from "./levels.js";

/* ================= 存储 ================= */
const KEY = "duidie:v1";
const DEF_SET = { sound: true, vib: true, shadow: true, theme: "auto", diff: "normal" };
const store = (() => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { lv: d.lv && typeof d.lv === "object" ? d.lv : {}, bests: { normal: Number(d.best) || 0, ...(d.bests || {}) }, seen: d.seen || {}, set: { ...DEF_SET, ...(d.set || {}) } };
  } catch { return { lv: {}, bests: {}, seen: {}, set: { ...DEF_SET } }; }
})();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };

/* ================= 工具 ================= */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const starsOf = (id) => store.lv[id]?.stars || 0;
const unlocked = (id) => id === 1 || starsOf(id - 1) > 0;
const totalStars = () => LEVELS.reduce((a, l) => a + starsOf(l.id), 0);
const nextLevel = () => (LEVELS.find((l) => unlocked(l.id) && !starsOf(l.id)) || LEVELS.findLast((l) => unlocked(l.id))).id;
let toastT;
function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2000); }
const diff = () => DIFFICULTY.find((d) => d.id === store.set.diff) || DIFFICULTY[1];
const bestOf = (id = store.set.diff) => store.bests[id] || 0;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

/* ================= 振动 ================= */
// 安卓：Vibration API。iOS 没有这个 API，只能借「点击 switch 开关」触发系统轻触反馈：
// 必须在 touchend / click 这类用户手势里同步触发（pointerdown 里无效），所以先记下，手指抬起时再触发。
let hapticAt = 0;
function iosHaptic() {
  try {
    const l = document.createElement("label"), i = document.createElement("input");
    i.type = "checkbox"; i.setAttribute("switch", "");
    l.setAttribute("aria-hidden", "true"); l.style.display = "none";
    l.append(i); document.head.append(l); l.click(); l.remove();
  } catch {}
}
const vibrate = (ms) => {
  if (!store.set.vib) return;
  if (navigator.vibrate) { try { navigator.vibrate(ms); } catch {} return; }
  hapticAt = performance.now();
};
// 先清标记再触发：label.click() 自己也会派发 click 事件，否则会无限递归
const flushHaptic = () => { const due = hapticAt && performance.now() - hapticAt < 600; hapticAt = 0; if (due) iosHaptic(); };
["touchend", "click", "keyup"].forEach((t) => addEventListener(t, flushHaptic, { capture: true, passive: true }));

/* ================= 音效（含 iOS 解锁 / 切后台恢复） ================= */
// iOS PWA 切到后台后，AudioContext 会进入 interrupted，resume() 经常恢复不了。
// 做法：切回前台后的第一次触摸，直接关掉旧的、新建一个 AudioContext。
let ac = null, unlockedAudio = false, noiseBuf = null, staleAudio = false;
function freshContext() {
  try { ac?.close(); } catch {}
  if (navigator.audioSession) { try { navigator.audioSession.type = "auto"; } catch {} }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  ac.onstatechange = () => { if (ac.state === "interrupted" || ac.state === "suspended") staleAudio = document.hidden || ac.state === "interrupted"; };
  noiseBuf = null; unlockedAudio = false;
}
function ensureAudio() {
  if (!store.set.sound) return;
  try {
    if (!ac || staleAudio || ac.state === "closed" || ac.state === "interrupted") { staleAudio = false; freshContext(); }
    if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback";
    if (ac.state !== "running") ac.resume().catch(() => {});
    if (!unlockedAudio) { const b = ac.createBufferSource(); b.buffer = ac.createBuffer(1, 1, 22050); b.connect(ac.destination); b.start(0); unlockedAudio = true; }
  } catch {}
}
["pointerdown", "touchend", "keydown"].forEach((t) => addEventListener(t, ensureAudio, { capture: true, passive: true }));
document.addEventListener("visibilitychange", () => { if (document.hidden) { staleAudio = true; try { ac?.suspend(); } catch {} } });
addEventListener("pageshow", (e) => { if (e.persisted) staleAudio = true; });
function tone(f, len = 0.15, vol = 0.14, type = "triangle", delay = 0, f2 = 0) {
  if (!ac || !store.set.sound) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + 0.05);
}
function thud(vol = 0.25) {
  if (!ac || !store.set.sound) return;
  if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length); }
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = noiseBuf; f.type = "lowpass"; f.frequency.value = 500; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  s.connect(f).connect(g).connect(ac.destination); s.start(t);
}
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
const SFX = {
  place() { thud(0.22); tone(300, 0.1, 0.08); },
  perfect(c) { const f = 523.25 * 2 ** (SCALE[Math.min(c - 1, SCALE.length - 1)] / 12); tone(f, 0.35, 0.16, "sine"); tone(f * 2, 0.25, 0.05, "sine", 0.02); thud(0.12); },
  fail() { tone(260, 0.55, 0.13, "sawtooth", 0, 90); thud(0.3); },
  win() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, 0.5, 0.14, "sine", i * 0.09)); },
  click() { tone(880, 0.06, 0.06, "sine"); },
};

/* ================= 场景 ================= */
const canvas = $("#gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 34, 50);
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
const hemi = new THREE.HemisphereLight(0xffffff, 0x7a84b8, 1.7);
const sun = new THREE.DirectionalLight(0xffffff, 2.3);
sun.castShadow = store.set.shadow;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 60 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
scene.add(hemi, sun, sun.target);

const BOX = new THREE.BoxGeometry(1, 1, 1);
const LH = 0.5, R = 4.6, BASE_H = 1.2;
const layerY = (k) => (k - 0.5) * LH; // 第 k 层中心（k ≥ 1）
function makeBlock(w, d, x, y, z, h, color) {
  const m = new THREE.Mesh(BOX, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.72, metalness: 0.04 }));
  m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  scene.add(m); return m;
}
const disposeMesh = (m) => { scene.remove(m); m.traverse?.((o) => { if (o.material) [].concat(o.material).forEach((x) => x.dispose()); if (o.geometry && o.geometry !== BOX) o.geometry.dispose(); }); };

/* ---------- 环境：浮空岛 + 云 + 星星 ---------- */
let env = null;
const rnd = (a, b) => a + Math.random() * (b - a);
function stdMat(color, extra = {}) { return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, ...extra }); }
function decoMesh(type) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const trunk = stdMat("#8a5a3a");
  if (type === "pine" || type === "snowpine") {
    add(new THREE.CylinderGeometry(0.08, 0.11, 0.4, 5), trunk, 0, 0.2, 0);
    add(new THREE.ConeGeometry(0.5, 1.1, 6), stdMat(type === "pine" ? "#3f9a5a" : "#4f8f80"), 0, 0.9, 0);
    if (type === "snowpine") add(new THREE.ConeGeometry(0.26, 0.45, 6), stdMat("#ffffff"), 0, 1.25, 0);
  } else if (type === "palm") {
    add(new THREE.CylinderGeometry(0.07, 0.11, 1.1, 5), trunk, 0, 0.55, 0);
    add(new THREE.IcosahedronGeometry(0.48, 0), stdMat("#4fb35c"), 0, 1.25, 0).scale.set(1.2, 0.7, 1.2);
  } else if (type === "cactus") {
    const c = stdMat("#5aa05a");
    add(new THREE.CylinderGeometry(0.17, 0.2, 1, 6), c, 0, 0.5, 0);
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 6), c, 0.26, 0.6, 0);
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.35, 6), c, -0.24, 0.45, 0);
  } else if (type === "crystal") {
    const col = ["#ff86d0", "#8f9bff", "#7af0e0"][Math.floor(Math.random() * 3)];
    add(new THREE.OctahedronGeometry(0.35, 0), stdMat(col, { emissive: col, emissiveIntensity: 0.6, roughness: 0.3 }), 0, 0.55, 0).scale.set(0.8, 2, 0.8);
  } else {
    add(new THREE.DodecahedronGeometry(0.28, 0), stdMat("#9a9aa8"), 0, 0.15, 0);
  }
  return g;
}
function buildEnv(wi) {
  if (env?.wi === wi) return;
  if (env) { disposeMesh(env.group); scene.remove(env.stars); env.stars.geometry.dispose(); env.stars.material.dispose(); }
  const w = WORLDS[wi], group = new THREE.Group();
  // 浮空岛
  const top = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.2, 0.7, 9), stdMat(w.ground));
  top.position.y = -BASE_H - 0.35; top.rotation.y = 0.3; top.receiveShadow = true; group.add(top);
  const cone = new THREE.ConeGeometry(4.2, 5.5, 9, 3), pos = cone.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > -2.74) { pos.setX(i, pos.getX(i) * rnd(0.8, 1.15)); pos.setZ(i, pos.getZ(i) * rnd(0.8, 1.15)); pos.setY(i, pos.getY(i) + rnd(-0.3, 0.3)); }
  cone.computeVertexNormals();
  const rock = new THREE.Mesh(cone, stdMat(w.rock)); rock.rotation.set(Math.PI, 0.3, 0); rock.position.y = -BASE_H - 0.7 - 2.75; group.add(rock);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd(-0.25, 0.25), r = rnd(2.6, 3.9), d = decoMesh(i % 3 === 2 ? "rock" : w.deco);
    d.position.set(Math.cos(a) * r, -BASE_H, Math.sin(a) * r); d.rotation.y = rnd(0, 6.28); d.scale.setScalar(rnd(0.8, 1.2)); group.add(d);
  }
  // 云 / 小行星：只放在塔的后方，不挡视线
  const clouds = [];
  for (let i = 0; i < 11; i++) {
    const c = new THREE.Group(), space = w.id === "galaxy";
    const mat = space ? stdMat(i % 2 ? "#6c5fae" : "#3f3878") : stdMat("#ffffff", { transparent: true, opacity: 0.85 });
    const n = space ? 1 : 3 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(space ? new THREE.DodecahedronGeometry(rnd(0.4, 0.9), 0) : new THREE.IcosahedronGeometry(rnd(0.6, 1.15), 0), mat);
      m.position.set(k * 0.9 - n * 0.45, rnd(-0.2, 0.25), rnd(-0.3, 0.3)); c.add(m);
    }
    const a = Math.PI * 1.25 + rnd(-0.6, 0.6), r = rnd(10, 17);
    c.userData = { x: Math.cos(a) * r, z: Math.sin(a) * r, y: rnd(-10, 22), ph: rnd(0, 6.28) };
    c.scale.setScalar(rnd(0.55, 0.85)); c.position.set(c.userData.x, c.userData.y, c.userData.z); group.add(c); clouds.push(c);
  }
  scene.add(group);
  // 星空
  const sp = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) { const a = rnd(0, 6.28), r = rnd(40, 70); sp[i * 3] = Math.cos(a) * r; sp[i * 3 + 1] = rnd(-40, 60); sp[i * 3 + 2] = Math.sin(a) * r; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0, depthWrite: false }));
  scene.add(stars);
  env = { wi, group, clouds, stars };
}

/* ---------- 天空颜色 ---------- */
const sky = { b: new THREE.Color("#ffe6c9"), t: new THREE.Color("#a9d6ff"), tb: new THREE.Color(), tt: new THREE.Color(), last: "" };
const DARK = new THREE.Color("#0a0e24");
const isDark = () => document.documentElement.dataset.theme === "dark";
function skyTarget() {
  const c = (a, b, f) => new THREE.Color(a).lerp(new THREE.Color(b), f);
  if (G?.mode === "endless") {
    const seq = WORLDS.flatMap((w) => [w.sky0, w.sky1]), x = (G.stack.length - 1) / 12.5, i = Math.floor(x) % seq.length, f = x - Math.floor(x), j = (i + 1) % seq.length;
    sky.tb.copy(c(seq[i][0], seq[j][0], f)); sky.tt.copy(c(seq[i][1], seq[j][1], f));
  } else {
    const w = WORLDS[G ? G.cfg.world : env?.wi || 0], f = G ? clamp((G.stack.length - 1) / G.cfg.h) : 0.3;
    sky.tb.copy(c(w.sky0[0], w.sky1[0], f)); sky.tt.copy(c(w.sky0[1], w.sky1[1], f));
  }
  if (isDark()) { sky.tb.lerp(DARK, 0.6); sky.tt.lerp(DARK, 0.62); }
}
function updateSky(dt) {
  skyTarget();
  const k = clamp(dt * 2.5);
  sky.b.lerp(sky.tb, k); sky.t.lerp(sky.tt, k);
  const b = "#" + sky.b.getHexString(), t = "#" + sky.t.getHexString(), key = b + t;
  if (key !== sky.last) {
    sky.last = key;
    const st = document.documentElement.style; st.setProperty("--sky1", b); st.setProperty("--sky2", t);
    scene.fog.color.copy(sky.b);
    $('meta[name="theme-color"]').content = t;
  }
  if (env) {
    const lum = sky.t.r * 0.3 + sky.t.g * 0.59 + sky.t.b * 0.11;
    const want = WORLDS[env.wi].stars || G?.mode === "endless" ? clamp((0.32 - lum) * 6) : 0;
    env.stars.material.opacity += (want - env.stars.material.opacity) * clamp(dt * 2);
    env.stars.visible = env.stars.material.opacity > 0.01;
  }
}

/* ---------- 相机 ---------- */
const cam = { y: 3, ty: 3, view: 13, tview: 13, az: Math.PI / 4, spin: false };
const EL = 0.6155, DIST = 30, MIN_W = 12.5;
function updateCamera(dt) {
  const k = clamp(dt * 3.2);
  cam.y += (cam.ty - cam.y) * k;
  cam.view += (cam.tview - cam.view) * clamp(dt * 2.2);
  if (cam.spin && !reduceMotion.matches) cam.az += dt * 0.16;
  else { let d = ((Math.PI / 4 - cam.az) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI; cam.az += d * clamp(dt * 3); }
  const aspect = view.w / view.h, hh = Math.max(cam.view, MIN_W / aspect) / 2;
  Object.assign(camera, { left: -hh * aspect, right: hh * aspect, top: hh, bottom: -hh });
  camera.updateProjectionMatrix();
  const ly = cam.y + hh * 0.12;
  camera.position.set(Math.cos(EL) * Math.cos(cam.az) * DIST, ly + Math.sin(EL) * DIST, Math.cos(EL) * Math.sin(cam.az) * DIST);
  camera.lookAt(0, ly, 0);
  scene.fog.near = DIST + 4 + hh * 0.4; scene.fog.far = scene.fog.near + 12 + hh * 1.1;
  sun.position.set(6, cam.y + 14, 4); sun.target.position.set(0, cam.y, 0);
  if (env) {
    env.stars.position.y = cam.y;
    for (const c of env.clouds) {
      const u = c.userData;
      if (u.y < cam.y - 16) u.y += 38 + rnd(0, 6); else if (u.y > cam.y + 26) u.y -= 38;
      c.position.y = u.y + Math.sin(perf * 0.5 + u.ph) * 0.3; c.rotation.y += dt * 0.04;
    }
  }
}
// 画布按 #stage 的实际尺寸（iOS 上 100lvh 会比 innerHeight 多出底部安全区）
const view = { w: 1, h: 1 };
function resize() { const s = $("#stage"); view.w = s.clientWidth || innerWidth; view.h = s.clientHeight || innerHeight; renderer.setSize(view.w, view.h, false); }
addEventListener("orientationchange", () => setTimeout(resize, 300));
new ResizeObserver(resize).observe(document.querySelector("#stage"));
addEventListener("resize", resize);

/* ================= 游戏 ================= */
let G = null, state = "home", perf = 0, demo = [];
const debris = [], fx = [];
const hasMod = (m) => G?.cfg.mods.includes(m);
function colorAt(layer, cfg = G?.cfg) {
  const w = WORLDS[cfg?.world ?? env?.wi ?? 0];
  const hue = cfg?.mode === "endless" ? 195 + layer * 5 : w.hue + layer * w.step;
  return new THREE.Color().setHSL((((hue % 360) + 360) % 360) / 360, 0.66, 0.6);
}
function clearTower() {
  for (const b of G?.stack || []) disposeMesh(b.mesh);
  if (G?.cur) disposeMesh(G.cur.mesh);
  if (G?.arrow) { scene.remove(G.arrow); G.arrow.dispose(); }
  for (const d of debris.splice(0)) disposeMesh(d.m);
  for (const f of fx.splice(0)) disposeMesh(f.m);
  demo.splice(0).forEach(disposeMesh);
  G = null;
}
function buildDemo(wi) {
  clearTower(); buildEnv(wi);
  const cfg = { world: wi }; let w = 3, d = 3, x = 0, z = 0;
  demo.push(makeBlock(w, d, 0, -BASE_H / 2, 0, BASE_H, colorAt(0, cfg)));
  for (let k = 1; k <= 9; k++) {
    if (k % 3 === 0) { if (k % 2) { w -= 0.25; x += 0.12; } else { d -= 0.25; z -= 0.12; } }
    demo.push(makeBlock(w, d, x, layerY(k), z, LH, colorAt(k, cfg)));
  }
  cam.ty = -1.2; cam.tview = 19; cam.spin = true;
}

function newGame(mode, id) {
  clearTower();
  const base = mode === "level" ? { ...LEVELS[id - 1], mode } : { ...ENDLESS, mode, world: 0, h: Infinity, name: "无尽模式", time: 0, wind: 0.2 };
  const D = diff();
  const cfg = { ...base, diff: D, speed: base.speed * D.speed, acc: base.acc * D.acc, tol: base.tol * D.tol, wind: base.wind * D.wind,
    time: Math.round(base.time * D.time), maxSpeed: (base.maxSpeed || 9) * D.speed };
  buildEnv(cfg.world);
  G = { mode, id, cfg, stack: [], layer: 0, perfects: 0, combo: 0, maxCombo: 0, t: 0, time: cfg.time, over: false, startAt: performance.now(), arrow: null };
  G.stack.push({ mesh: makeBlock(cfg.w, cfg.w, 0, -BASE_H / 2, 0, BASE_H, colorAt(0)), x: 0, z: 0, w: cfg.w, d: cfg.w });
  spawnNext();
  cam.ty = 0; cam.tview = 13; cam.spin = false;
  state = "play"; showOnly("hud");
  $("#tapHint").hidden = !!store.seen.played;
  $("#timebar").hidden = !cfg.time;
  $("#hudMods").innerHTML = (D.id !== "normal" ? `<span>难度 · ${D.name}</span>` : "") + cfg.mods.map((m) => `<span>${MOD_INFO[m].icon} ${MOD_INFO[m].name}</span>`).join("");
  updateHud();
  pop(mode === "level" ? `第 ${id} 关 · ${cfg.name}` : "无尽模式", 1.4);
}
function spawnNext() {
  const top = G.stack.at(-1), k = G.stack.length, axis = k % 2 ? "x" : "z";
  let w = top.w, d = top.d;
  if (hasMod("shrink") && k > 1) { w *= 0.985; d *= 0.985; }
  const sign = hasMod("random") ? (Math.random() < 0.5 ? -1 : 1) : -1;
  const speed = Math.min(G.cfg.maxSpeed || 9, G.cfg.speed + (k - 1) * G.cfg.acc);
  const y = layerY(k), mesh = makeBlock(w, d, axis === "x" ? sign * R : top.x, y, axis === "z" ? sign * R : top.z, LH, colorAt(k));
  G.cur = { mesh, axis, pos: sign * R, dir: -sign, speed, w, d, y };
  if (hasMod("wind")) {
    let v = (Math.random() * 2 - 1) * G.cfg.wind;
    if (Math.abs(v) < G.cfg.wind * 0.35) v = Math.sign(v || 1) * G.cfg.wind * 0.35;
    G.wind = v;
    if (G.arrow) { scene.remove(G.arrow); G.arrow.dispose(); }
    const dir = new THREE.Vector3(axis === "x" ? Math.sign(v) : 0, 0, axis === "z" ? Math.sign(v) : 0);
    const len = 0.7 + (Math.abs(v) / G.cfg.wind) * 1.4;
    G.arrow = new THREE.ArrowHelper(dir, new THREE.Vector3(top.x - dir.x * len / 2, y + LH * 0.5 + 0.35, top.z - dir.z * len / 2), len, 0xffffff, 0.45, 0.32);
    G.arrow.traverse((o) => { if (o.material) { o.material.transparent = true; o.material.opacity = 0.9; o.material.depthTest = false; } });
    G.arrow.renderOrder = 10; scene.add(G.arrow);
  }
}
function place() {
  if (!G || G.over || state !== "play" || performance.now() - G.startAt < 250) return;
  if (!store.seen.played) { store.seen.played = 1; save(); $("#tapHint").hidden = true; }
  const c = G.cur, top = G.stack.at(-1), ax = c.axis, cfg = G.cfg;
  const tc = ax === "x" ? top.x : top.z, tsz = ax === "x" ? top.w : top.d;
  let p = c.pos + (hasMod("wind") ? G.wind : 0), size = ax === "x" ? c.w : c.d;
  const lo = Math.max(p - size / 2, tc - tsz / 2), hi = Math.min(p + size / 2, tc + tsz / 2);
  if (hi - lo <= 0) { // 完全落空
    c.mesh.position[ax] = p;
    debris.push({ m: c.mesh, v: new THREE.Vector3(ax === "x" ? c.dir * 1.5 : 0, 0, ax === "z" ? c.dir * 1.5 : 0), av: new THREE.Vector3(rnd(-2, 2), 0, rnd(-2, 2)) });
    G.cur = null; return fail("没接住");
  }
  let perfect = Math.abs(p - tc) <= cfg.tol && size <= tsz + 1e-6;
  if (perfect) {
    p = tc; G.combo++; G.perfects++; G.maxCombo = Math.max(G.maxCombo, G.combo);
    if (cfg.diff.grow && G.combo >= cfg.diff.grow && size < cfg.w) { size = Math.min(cfg.w, size + 0.12); pop(`完美 ×${G.combo} · 变大了`); } else pop(G.combo > 1 ? `完美 ×${G.combo}` : "完美");
    ring(top, ax === "x" ? size : c.w, ax === "z" ? size : c.d, c.y + LH / 2);
    SFX.perfect(G.combo); vibrate(18);
  } else {
    G.combo = 0;
    const a0 = p - size / 2, a1 = p + size / 2;
    if (a0 < lo - 1e-6) cutPiece(c, ax, a0, lo, -1);
    if (a1 > hi + 1e-6) cutPiece(c, ax, hi, a1, 1);
    size = hi - lo; p = (lo + hi) / 2;
    SFX.place(); vibrate(8);
  }
  c.mesh.position[ax] = p; c.mesh.scale[ax] = size;
  if (ax === "x") c.w = size; else c.d = size;
  G.stack.push({ mesh: c.mesh, x: c.mesh.position.x, z: c.mesh.position.z, w: c.w, d: c.d });
  c.mesh.material.opacity = 1; c.mesh.material.transparent = false; c.mesh.material.depthWrite = true;
  G.cur = null;
  const n = G.stack.length - 1;
  cam.ty = layerY(n);
  bump(); updateHud();
  if (n >= cfg.h) return win();
  spawnNext();
}
function cutPiece(c, ax, a, b, side) {
  const len = b - a, mesh = makeBlock(ax === "x" ? len : c.w, ax === "z" ? len : c.d, ax === "x" ? (a + b) / 2 : c.mesh.position.x, c.y, ax === "z" ? (a + b) / 2 : c.mesh.position.z, LH, c.mesh.material.color);
  const v = new THREE.Vector3(ax === "x" ? side * rnd(1, 2) : 0, rnd(0.5, 1.5), ax === "z" ? side * rnd(1, 2) : 0);
  debris.push({ m: mesh, v, av: new THREE.Vector3(ax === "z" ? side * rnd(2, 4) : rnd(-1, 1), 0, ax === "x" ? -side * rnd(2, 4) : rnd(-1, 1)) });
  if (debris.length > 40) disposeMesh(debris.shift().m);
}
function ring(top, w, d, y) {
  const s = new THREE.Shape(), o = 0.06, hw = w / 2 + 0.22, hd = d / 2 + 0.22;
  s.moveTo(-hw, -hd); s.lineTo(hw, -hd); s.lineTo(hw, hd); s.lineTo(-hw, hd); s.lineTo(-hw, -hd);
  const hole = new THREE.Path(); hole.moveTo(-hw + o, -hd + o); hole.lineTo(-hw + o, hd - o); hole.lineTo(hw - o, hd - o); hole.lineTo(hw - o, -hd + o); hole.lineTo(-hw + o, -hd + o); s.holes.push(hole);
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(top.x, y + 0.02, top.z); scene.add(m);
  fx.push({ m, t: 0 });
}
function fail(reason) {
  G.over = true; G.result = { win: false, reason };
  if (G.arrow) G.arrow.visible = false;
  SFX.fail(); vibrate([40, 40, 80]);
  setTimeout(() => endGame(), 900);
  zoomOut();
}
function win() {
  G.over = true; G.result = { win: true }; G.winT = G.t;
  SFX.win(); vibrate([20, 30, 20, 30, 60]);
  pop("通关！", 1.2);
  setTimeout(() => endGame(), 1300);
  zoomOut();
}
function zoomOut() {
  const topY = layerY(G.stack.length - 1) + LH / 2;
  cam.ty = (topY - BASE_H - 3) / 2; cam.tview = Math.max(13, (topY + BASE_H + 6) * 1.25);
}
function endGame() {
  if (!G) return;
  state = "result"; cam.spin = true;
  const layers = G.stack.length - 1, r = G.result;
  $("#rBadge").textContent = ""; $("#rStars").innerHTML = "";
  if (G.mode === "level") {
    const cfg = G.cfg, stars = r.win ? (G.perfects >= cfg.p3 ? 3 : G.perfects >= cfg.p2 ? 2 : 1) : 0;
    const old = store.lv[G.id] || { stars: 0, best: 0 };
    if (r.win && stars > old.stars) $("#rBadge").textContent = old.stars ? "刷新星级" : "新关卡完成";
    store.lv[G.id] = { stars: Math.max(old.stars, stars), best: Math.max(old.best, layers) }; save();
    $("#rTitle").textContent = r.win ? `第 ${G.id} 关 通关！` : `${r.reason}…`;
    $("#rStars").innerHTML = [1, 2, 3].map((i) => `<span class="${i <= stars ? "on" : ""}" style="animation-delay:${0.15 + i * 0.18}s">★</span>`).join("");
    $("#rStats").innerHTML = stat(`${layers}/${cfg.h}`, "层数") + stat(G.perfects, "完美") + stat(G.maxCombo, "最大连击") +
      `<p class="muted small" style="grid-column:1/-1;margin:4px 0 0">★★ 需要 ${cfg.p2} 次完美 · ★★★ 需要 ${cfg.p3} 次完美</p>`;
    const next = r.win && G.id < LEVELS.length;
    $("#rMainText").textContent = next ? "下一关" : r.win ? "全部通关！回到选关" : "再试一次";
    $("#rMain").dataset.act = next ? "next" : r.win ? "levels" : "retry";
    $("#rRetry").hidden = !r.win;
    $("#rLevels").hidden = false;
    if (r.win && stars >= 1 && WORLDS[cfg.world] && cfg.idx === 9 && G.id < LEVELS.length) toast(`解锁新世界：${WORLDS[cfg.world + 1].name}`);
  } else {
    const best = bestOf(), rec = layers > best;
    if (rec) { store.bests[store.set.diff] = layers; save(); $("#rBadge").textContent = "新纪录！"; }
    $("#rTitle").textContent = `叠了 ${layers} 层`; $("#rBadge").textContent ||= `难度 · ${cfg0().diff.name}`;
    $("#rStats").innerHTML = stat(layers, "高度") + stat(G.perfects, "完美") + stat(Math.max(best, layers), "最高纪录");
    $("#rMainText").textContent = "再来一局"; $("#rMain").dataset.act = "retry";
    $("#rRetry").hidden = true; $("#rLevels").hidden = true;
  }
  showOnly("result");
}
const cfg0 = () => G.cfg;
const stat = (v, l) => `<div><b>${v}</b><small>${l}</small></div>`;

/* ---------- 每帧 ---------- */
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; perf = now / 1000;
  if (G && state === "play" && !G.over && G.cur) {
    G.t += dt;
    const c = G.cur;
    let sp = c.speed; if (hasMod("pulse")) sp *= 1 + 0.6 * Math.sin(G.t * 2.6);
    c.pos += c.dir * sp * dt;
    if (c.pos > R) { c.pos = 2 * R - c.pos; c.dir = -1; } else if (c.pos < -R) { c.pos = -2 * R - c.pos; c.dir = 1; }
    c.mesh.position[c.axis] = c.pos;
    if (hasMod("blink")) {
      const ph = (G.t % 1.4) / 1.4, want = ph < 0.6 ? 1 : 0.06, m = c.mesh.material;
      m.transparent = true; m.opacity += (want - m.opacity) * clamp(dt * 16); m.depthWrite = m.opacity > 0.9;
      c.mesh.castShadow = m.opacity > 0.5;
    }
    if (G.cfg.time) {
      G.time -= dt; updateTimer();
      if (G.time <= 0) { G.time = 0; disposeMesh(c.mesh); G.cur = null; fail("时间到"); }
    }
  } else if (G && state === "play" && G.over) G.t += dt;
  if (G?.winT != null) G.stack.forEach((b, i) => { const k = clamp(1 - Math.abs((G.t - G.winT) * 16 - i) / 3); b.mesh.material.emissive.setScalar(k * 0.45); });
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.v.y -= 20 * dt; d.m.position.addScaledVector(d.v, dt);
    d.m.rotation.x += d.av.x * dt; d.m.rotation.z += d.av.z * dt;
    if (d.m.position.y < cam.y - 30) { disposeMesh(d.m); debris.splice(i, 1); }
  }
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.t += dt; const k = f.t / 0.6;
    f.m.scale.setScalar(1 + k * 0.45); f.m.material.opacity = 0.9 * (1 - k);
    if (k >= 1) { disposeMesh(f.m); fx.splice(i, 1); }
  }
  updateSky(dt); updateCamera(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

/* ================= HUD ================= */
function updateHud() {
  if (!G) return;
  const n = G.stack.length - 1;
  $("#score").textContent = n;
  $("#goal").textContent = G.mode === "level" ? `目标 ${n} / ${G.cfg.h}` : `最高 ${Math.max(bestOf(), n)}`;
  $("#hudRight").innerHTML = `<span>✦ ${G.perfects}</span>${G.combo > 1 ? `<span>连击 ${G.combo}</span>` : ""}`;
}
function updateTimer() {
  const f = clamp(G.time / G.cfg.time);
  $("#timefill").style.transform = `scaleX(${f})`;
  $("#timetext").textContent = `${Math.ceil(G.time)} 秒`;
  $("#timebar").classList.toggle("low", G.time < 8);
}
function bump() { const s = $("#score"); s.classList.remove("bump"); void s.offsetWidth; s.classList.add("bump"); setTimeout(() => s.classList.remove("bump"), 150); }
let popT;
function pop(text, dur = 0.9) {
  const p = $("#pop"); p.textContent = text; p.classList.remove("show"); void p.offsetWidth;
  p.style.animationDuration = dur + "s"; p.classList.add("show");
  clearTimeout(popT); popT = setTimeout(() => p.classList.remove("show"), dur * 1000);
}

/* ================= 界面 ================= */
const SCREENS = ["home", "levels", "pause", "result", "settings", "tip", "hud"];
function showOnly(...ids) { SCREENS.forEach((s) => ($("#" + s).hidden = !ids.includes(s))); if (ids.includes("pause") || ids.includes("result") || ids.includes("tip")) $("#hud").hidden = !G; }
function goHome() {
  state = "home"; buildDemo(LEVELS[nextLevel() - 1].world);
  const nl = LEVELS[nextLevel() - 1];
  $("#playSub").textContent = totalStars() ? `继续第 ${nl.id} 关 · ${nl.name}` : "从第 1 关开始";
  $("#endlessSub").textContent = (bestOf() ? `最高 ${bestOf()} 层` : "能叠多高叠多高") + ` · ${diff().name}`;
  $("#starTotal").textContent = `★ ${totalStars()} / ${LEVELS.length * 3}`;
  showOnly("home");
}
function goLevels() {
  state = "levels";
  $("#levelsStars").textContent = `★ ${totalStars()} / ${LEVELS.length * 3}`;
  const nx = nextLevel();
  $("#worlds").innerHTML = WORLDS.map((w, wi) => {
    const lv = LEVELS.filter((l) => l.world === wi), st = lv.reduce((a, l) => a + starsOf(l.id), 0), locked = !unlocked(lv[0].id);
    return `<div class="world${locked ? " locked" : ""}" style="background:linear-gradient(150deg, ${w.sky0[1]}, ${w.sky1[1]})">
      <div class="w-head"><b>${wi + 1}. ${w.name}</b><span>★ ${st}/30</span></div><div class="w-desc">${w.desc}</div>
      <div class="lv-grid">${lv.map((l) => {
        const s = starsOf(l.id), un = unlocked(l.id);
        return `<button class="lv${l.id === nx ? " next" : ""}" data-lv="${l.id}" ${un ? "" : "disabled"} aria-label="第 ${l.id} 关 ${l.name}${un ? `，${s} 星` : "，未解锁"}">
          <b>${un ? l.id : "🔒"}</b><span class="st">${un ? "★".repeat(s) + `<i>${"★".repeat(3 - s)}</i>` : ""}</span><span class="md">${l.mods.map((m) => MOD_INFO[m].icon).join("")}</span></button>`;
      }).join("")}</div></div>`;
  }).join("");
  showOnly("levels");
  requestAnimationFrame(() => $(`[data-lv="${nx}"]`)?.scrollIntoView({ block: "center", behavior: "instant" }));
}
function startLevel(id) {
  const unseen = LEVELS[id - 1].mods.filter((m) => !store.seen[m]);
  if (unseen.length) {
    const m = unseen[0], info = MOD_INFO[m];
    $("#tipIcon").textContent = info.icon; $("#tipTitle").textContent = `新机制：${info.name}`; $("#tipText").textContent = info.desc;
    showOnly("tip");
    $("#tipOk").onclick = () => { store.seen[m] = 1; save(); SFX.click(); startLevel(id); };
    return;
  }
  newGame("level", id);
}
function pauseGame() {
  if (state !== "play" || !G || G.over) return;
  state = "paused";
  $("#pauseInfo").textContent = G.mode === "level" ? `第 ${G.id} 关 · ${G.cfg.name} · 目标 ${G.cfg.h} 层` : `无尽模式 · 当前 ${G.stack.length - 1} 层`;
  showOnly("pause", "hud");
}
function resumeGame() { if (state !== "paused") return; state = "play"; G.startAt = performance.now(); showOnly("hud"); }

$("#playBtn").onclick = () => { SFX.click(); startLevel(nextLevel()); };
$("#endlessBtn").onclick = () => { SFX.click(); newGame("endless"); };
$("#levelsBtn").onclick = () => { SFX.click(); goLevels(); };
$$("[data-back]").forEach((b) => (b.onclick = () => { SFX.click(); goHome(); }));
$("#worlds").addEventListener("click", (e) => { const b = e.target.closest("[data-lv]"); if (b && !b.disabled) { SFX.click(); startLevel(+b.dataset.lv); } });
$("#pauseBtn").onclick = (e) => { e.stopPropagation(); pauseGame(); };
$("#resumeBtn").onclick = resumeGame;
$("#restartBtn").onclick = () => (G.mode === "level" ? newGame("level", G.id) : newGame("endless"));
$("#quitBtn").onclick = goHome;
$("#rMain").onclick = () => {
  const a = $("#rMain").dataset.act; SFX.click();
  if (a === "next") startLevel(G.id + 1); else if (a === "levels") goLevels(); else G.mode === "level" ? newGame("level", G.id) : newGame("endless");
};
$("#rRetry").onclick = () => newGame("level", G.id);
$("#rLevels").onclick = goLevels;
$("#rHome").onclick = goHome;
$("#rShot").onclick = screenshot;

// 点击 / 空格放下方块
$("#stage").addEventListener("pointerdown", (e) => { if (state === "play") { e.preventDefault(); place(); } });
addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if ((e.code === "Space" || e.key === "Enter") && state === "play") { e.preventDefault(); place(); }
  else if (e.key === "Escape" || e.key.toLowerCase() === "p") { state === "play" ? pauseGame() : state === "paused" ? resumeGame() : null; }
});
document.addEventListener("visibilitychange", () => { if (document.hidden) pauseGame(); });

/* ---------- 设置 ---------- */
function openSettings() {
  $$("[data-set]").forEach((i) => (i.checked = !!store.set[i.dataset.set]));
  $$("#themeSeg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.th === store.set.theme));
  $("#diffSeg").innerHTML = DIFFICULTY.map((d) => `<button data-df="${d.id}" aria-pressed="${d.id === store.set.diff}">${d.name}</button>`).join("");
  $("#diffDesc").textContent = diff().desc + (G && state !== "home" ? "（下一局生效）" : "");
  $("#settings").hidden = false;
}
$("#setBtn").onclick = () => { SFX.click(); openSettings(); };
$$("[data-close]").forEach((b) => (b.onclick = () => ($("#settings").hidden = true)));
$$("[data-set]").forEach((i) => (i.onchange = () => { store.set[i.dataset.set] = i.checked; save(); if (i.dataset.set === "shadow") sun.castShadow = i.checked; if (i.dataset.set === "sound" && i.checked) ensureAudio(); }));
$("#diffSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-df]"); if (!b) return; store.set.diff = b.dataset.df; save(); openSettings(); if (state === "home") goHome(); });
$("#themeSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-th]"); if (!b) return; store.set.theme = b.dataset.th; save(); applyTheme(); openSettings(); });
$("#resetBtn").onclick = () => { if (!confirm("确定清空所有关卡星级和最高纪录吗？")) return; store.lv = {}; store.bests = {}; store.seen = {}; save(); $("#settings").hidden = true; goHome(); toast("进度已重置"); };
const sysDark = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  document.documentElement.dataset.theme = store.set.theme === "auto" ? (sysDark.matches ? "dark" : "light") : store.set.theme;
  $("#themeBtn").textContent = isDark() ? "☾" : "☀";
}
sysDark.addEventListener("change", applyTheme);
$("#themeBtn").onclick = () => { store.set.theme = isDark() ? "light" : "dark"; save(); applyTheme(); };

/* ---------- 截图 ---------- */
async function screenshot() {
  renderer.render(scene, camera);
  const src = renderer.domElement, c = document.createElement("canvas");
  c.width = src.width; c.height = src.height;
  const g = c.getContext("2d"), gr = g.createLinearGradient(0, c.height, 0, 0);
  gr.addColorStop(0, "#" + sky.b.getHexString()); gr.addColorStop(1, "#" + sky.t.getHexString());
  g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0);
  const s = c.width / 400, font = getComputedStyle(document.body).fontFamily, n = G ? G.stack.length - 1 : 0;
  g.textAlign = "center"; g.fillStyle = "#fff"; g.shadowColor = "rgba(40,30,110,.45)"; g.shadowBlur = 14 * s;
  g.font = `900 ${34 * s}px ${font}`; g.fillText("叠云塔", c.width / 2, 60 * s);
  g.font = `700 ${16 * s}px ${font}`;
  g.fillText(G?.mode === "level" ? `第 ${G.id} 关 · ${G.cfg.name} · ${n} 层` : `无尽模式 · ${n} 层`, c.width / 2, 88 * s);
  const blob = await new Promise((r) => c.toBlob(r, "image/png")), name = `叠云塔-${n}层.png`, file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ files: [file], title: "叠云塔" }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast("截图已保存");
}

/* ---------- PWA ---------- */
let installEvt = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; $("#installBtn").hidden = false; });
$("#installBtn").onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $("#installBtn").hidden = true; };
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

/* ---------- 启动 ---------- */
applyTheme(); resize(); goHome();
requestAnimationFrame(frame);
// 调试 / 测试用
window.__dd = { get G() { return G; }, get state() { return state; }, place, newGame, startLevel, LEVELS };
