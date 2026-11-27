// The Backrooms — a playable 3D exploration game (Three.js, single page).
// First person, pre-generated maze, Almond Water to collect, one entity.
// Low-end friendly: no shadows, one dynamic light, instanced geometry,
// capped pixel ratio, procedural textures and audio (zero external assets
// besides the vendored Three.js build).
import * as THREE from '../vendor/three.module.min.js';
import { generateMap, findPath, isWalkable, isPool, CELL, W, H, WALL } from './mapgen.js';

const map = generateMap(); // fixed seed — same maze every visit
const WORLD_W = W * CELL, WORLD_H = H * CELL;
const cellToWorld = (cx, cy) => ({
  x: (cx - W / 2 + 0.5) * CELL,
  z: (cy - H / 2 + 0.5) * CELL,
});
const worldToCell = (x, z) => ({
  x: Math.floor(x / CELL + W / 2),
  y: Math.floor(z / CELL + H / 2),
});

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0902);
scene.fog = new THREE.FogExp2(0x8a7d3a, 0.028); // the hum-yellow haze

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 120);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xfff2b0, 0x3a2f10, 0.85));
const playerLight = new THREE.PointLight(0xffe9a0, 22, 20, 1.6);
playerLight.position.set(0, 2.9, 0);
scene.add(playerLight);

// ------------------------------------------------------- procedural textures
function canvasTexture(size, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const rnd = (() => { let s = 987654321; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; })();

const carpetTex = canvasTexture(256, (g, s) => {
  g.fillStyle = '#8a7433'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${40 + rnd() * 90 | 0},${30 + rnd() * 70 | 0},10,${0.12 + rnd() * 0.25})`;
    g.fillRect(rnd() * s, rnd() * s, 2, 2);
  }
  g.strokeStyle = 'rgba(60,45,10,0.35)'; g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, s); g.stroke();
    g.beginPath(); g.moveTo(0, i * 64); g.lineTo(s, i * 64); g.stroke();
  }
  // damp stains — this place is old and wet in places
  for (let i = 0; i < 7; i++) {
    g.fillStyle = 'rgba(40,30,5,0.18)';
    g.beginPath(); g.ellipse(rnd() * s, rnd() * s, 20 + rnd() * 40, 14 + rnd() * 26, rnd() * 3, 0, 7); g.fill();
  }
}, WORLD_W / 8, WORLD_H / 8);

const wallTex = canvasTexture(256, (g, s) => {
  g.fillStyle = '#b8a24a'; g.fillRect(0, 0, s, s);
  g.fillStyle = '#a8923e';
  for (let y = 0; y < s; y += 32) g.fillRect(0, y, s, 3); // wallpaper seams
  g.fillStyle = 'rgba(90,70,20,0.25)';
  for (let i = 0; i < 26; i++) { // vertical stripe wear
    const x = rnd() * s; g.fillRect(x, 0, 2 + rnd() * 5, s);
  }
  for (let i = 0; i < 5; i++) { // damp patches creeping up from the floor
    g.fillStyle = 'rgba(60,50,15,0.20)';
    g.beginPath(); g.ellipse(rnd() * s, s, 24 + rnd() * 40, 18 + rnd() * 30, 0, Math.PI, 0); g.fill();
  }
});

const ceilTex = canvasTexture(256, (g, s) => {
  g.fillStyle = '#cfc39a'; g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(90,80,50,0.6)'; g.lineWidth = 3;
  for (let i = 0; i <= 2; i++) {
    g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, s); g.stroke();
    g.beginPath(); g.moveTo(0, i * 128); g.lineTo(s, i * 128); g.stroke();
  }
  for (let i = 0; i < 800; i++) {
    g.fillStyle = `rgba(80,70,40,${rnd() * 0.2})`;
    g.fillRect(rnd() * s, rnd() * s, 2, 2);
  }
}, WORLD_W / 8, WORLD_H / 8);

// ------------------------------------------------------------------- world
const WALL_H = 3.4;
const wallGeo = new THREE.BoxGeometry(CELL, WALL_H, CELL);
const wallMat = new THREE.MeshLambertMaterial({ map: wallTex });
let wallCount = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (map.grid[y][x] === WALL) wallCount++;
const walls = new THREE.InstancedMesh(wallGeo, wallMat, wallCount);
{
  const m = new THREE.Matrix4(); let i = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (map.grid[y][x] !== WALL) continue;
    const p = cellToWorld(x, y);
    m.makeTranslation(p.x, WALL_H / 2, p.z);
    walls.setMatrixAt(i++, m);
  }
}
scene.add(walls);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(WORLD_W, WORLD_H),
  new THREE.MeshLambertMaterial({ map: carpetTex }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);

const ceil = new THREE.Mesh(
  new THREE.PlaneGeometry(WORLD_W, WORLD_H),
  new THREE.MeshLambertMaterial({ map: ceilTex }));
ceil.rotation.x = Math.PI / 2; ceil.position.y = WALL_H; scene.add(ceil);

// Fluorescent panels: instanced, emissive — the only "lights" in the place.
const panelGeo = new THREE.BoxGeometry(2.2, 0.06, 1.1);
const panelMat = new THREE.MeshBasicMaterial({ color: 0xfff6c8 });
const panelCells = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (map.grid[y][x] !== WALL && (x * 7 + y * 13) % 5 === 0) panelCells.push([x, y]);
}
const panels = new THREE.InstancedMesh(panelGeo, panelMat, panelCells.length);
{
  const m = new THREE.Matrix4();
  panelCells.forEach(([x, y], i) => {
    const p = cellToWorld(x, y);
    m.makeTranslation(p.x, WALL_H - 0.05, p.z);
    panels.setMatrixAt(i, m);
  });
}
scene.add(panels);
// A few panels are dying — they flicker. They live in their own mesh so
// only they flicker.
const flickerCells = panelCells.filter((_, i) => i % 9 === 0);
const flickerPanels = new THREE.InstancedMesh(panelGeo, panelMat.clone(), flickerCells.length);
{
  const m = new THREE.Matrix4();
  flickerCells.forEach(([x, y], i) => {
    const p = cellToWorld(x, y);
    m.makeTranslation(p.x, WALL_H - 0.05, p.z);
    flickerPanels.setMatrixAt(i, m);
  });
}
scene.add(flickerPanels);

// Pillars in the big rooms + a few abandoned pieces of furniture.
const pillarGeo = new THREE.BoxGeometry(0.7, WALL_H, 0.7);
const pillarMat = new THREE.MeshLambertMaterial({ map: wallTex });
const pillarSpots = [];
for (const r of map.rooms) {
  if (r.w >= 7 && r.h >= 6) {
    for (let x = r.x + 2; x < r.x + r.w - 1; x += 3)
      for (let y = r.y + 2; y < r.y + r.h - 1; y += 3)
        if (map.grid[y][x] !== WALL) pillarSpots.push([x, y]);
  }
}
const pillars = new THREE.InstancedMesh(pillarGeo, pillarMat, pillarSpots.length);
{
  const m = new THREE.Matrix4();
  pillarSpots.forEach(([x, y], i) => {
    const p = cellToWorld(x, y);
    m.makeTranslation(p.x, WALL_H / 2, p.z);
    pillars.setMatrixAt(i, m);
  });
}
scene.add(pillars);
const furnitureMat = new THREE.MeshLambertMaterial({ color: 0x4a3d22 });
for (let i = 0; i < 8; i++) {
  const r = map.rooms[(i * 2 + 1) % map.rooms.length];
  const p = cellToWorld(r.x + 1 + (i % 3), r.y + 1 + (i % 2));
  if (map.grid[r.y + 1 + (i % 2)][r.x + 1 + (i % 3)] === WALL) continue;
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.9), furnitureMat);
  table.position.set(p.x, 0.75, p.z); scene.add(table);
  for (const [dx, dz] of [[-0.7, -0.35], [0.7, -0.35], [-0.7, 0.35], [0.7, 0.35]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.75, 0.07), furnitureMat);
    leg.position.set(p.x + dx, 0.37, p.z + dz); scene.add(leg);
  }
  const chair = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.5), furnitureMat);
  chair.position.set(p.x + 1.4, 0.45, p.z + 0.8); chair.rotation.y = i; scene.add(chair);
}

// Service corridor pipes (along the south spine).
{
  const pipeMat = new THREE.MeshLambertMaterial({ color: 0x5a5a52 });
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, WORLD_W - 16, 8), pipeMat);
  pipe.rotation.z = Math.PI / 2;
  const sp = cellToWorld(2, H - 4);
  pipe.position.set(0, 2.9, sp.z + 1.4); scene.add(pipe);
}

// Stairwells: steps descending into black. They lead nowhere.
for (const s of map.stairwells) {
  const p0 = cellToWorld(s.x, s.y);
  for (let i = 0; i < 5; i++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(s.w * CELL - 0.4, 0.28, 0.8),
      new THREE.MeshLambertMaterial({ color: 0x6e6752 }));
    step.position.set(p0.x, 0.14 + i * 0.0, p0.z - 1.2 + i * 0.8);
    step.position.y = WALL_H * 0.02 + (4 - i) * 0.28;
    scene.add(step);
  }
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(s.w * CELL - 0.4, 3),
    new THREE.MeshBasicMaterial({ color: 0x000000 }));
  dark.position.set(p0.x, 1.2, p0.z + 2.4); scene.add(dark);
}

// Flooded areas: shallow, reflective pools.
const poolMeshes = [];
for (const pool of map.pools) {
  const p = cellToWorld(pool.x, pool.y);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(pool.w * CELL, pool.h * CELL),
    new THREE.MeshStandardMaterial({
      color: 0x2a4a55, transparent: true, opacity: 0.72,
      roughness: 0.08, metalness: 0.55,
    }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(p.x + (pool.w - 1) * CELL / 2, 0.06, p.z + (pool.h - 1) * CELL / 2);
  scene.add(m); poolMeshes.push(m);
}

// ------------------------------------------------------------- collectibles
const bottleMat = new THREE.MeshStandardMaterial({ color: 0xd8e6d0, roughness: 0.3, emissive: 0x223311, emissiveIntensity: 0.4 });
const labelMat = new THREE.MeshBasicMaterial({ color: 0xc9a227 });
const bottles = map.bottles.map((b) => {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.55, 10), bottleMat);
  body.position.y = 0.55; g.add(body);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8),
    new THREE.MeshStandardMaterial({ color: 0x222222 }));
  cap.position.y = 0.88; g.add(cap);
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.2, 10, 1, true), labelMat);
  label.position.y = 0.55; g.add(label);
  const p = cellToWorld(b.x, b.y);
  g.position.set(p.x, 0, p.z);
  g.userData = { taken: false, cell: b, phase: Math.random() * 6 };
  scene.add(g);
  return g;
});

// The exit door — appears only after all 8 bottles are collected.
const exitDoor = new THREE.Group();
{
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveIntensity: 0.9 }));
  frame.position.y = 1.3; exitDoor.add(frame);
  const glow = new THREE.PointLight(0xffffff, 14, 14, 1.5);
  glow.position.y = 1.6; exitDoor.add(glow);
}
exitDoor.visible = false;
scene.add(exitDoor);
let exitCell = null;

// ------------------------------------------------------------------ entity
const entity = new THREE.Group();
{
  const skin = new THREE.MeshBasicMaterial({ color: 0x050505 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.5, 1.5, 8), skin);
  body.position.y = 1.05; entity.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), skin);
  head.position.y = 2.05; entity.add(head);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const dx of [-0.1, 0.1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eye.position.set(dx, 2.08, 0.22); entity.add(eye);
  }
  const armGeo = new THREE.CylinderGeometry(0.07, 0.05, 1.3, 6);
  for (const dx of [-0.42, 0.42]) {
    const arm = new THREE.Mesh(armGeo, skin);
    arm.position.set(dx, 1.15, 0); arm.rotation.z = dx > 0 ? -0.15 : 0.15;
    entity.add(arm);
  }
}
scene.add(entity);
const entityState = {
  path: [], speed: 1.7, mode: 'wander', // wander | hunt | gone
  retargetIn: 0, teleportIn: 24, lastSeen: 0,
};
function placeEntityAt(cell) {
  const p = cellToWorld(cell.x, cell.y);
  entity.position.set(p.x, 0, p.z);
  entityState.path = []; entityState.mode = 'wander'; entityState.retargetIn = 0;
}
placeEntityAt(map.entitySpawn);

// -------------------------------------------------------------------- audio
let AC = null, humGain, whisperGain, heartGain;
function initAudio() {
  if (AC) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
    // Fluorescent hum: 120 Hz + faint 240 Hz, always there.
    humGain = AC.createGain(); humGain.gain.value = 0.035; humGain.connect(master);
    for (const f of [120, 240]) {
      const o = AC.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      o.connect(humGain); o.start();
    }
    // Whisper bed (looped filtered noise) — louder as sanity falls.
    const buf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 2;
    whisperGain = AC.createGain(); whisperGain.gain.value = 0; whisperGain.connect(master);
    src.connect(bp); bp.connect(whisperGain); src.start();
    // Heartbeat, driven by proximity to the entity.
    heartGain = AC.createGain(); heartGain.gain.value = 0; heartGain.connect(master);
    const hb = AC.createOscillator(); hb.type = 'sine'; hb.frequency.value = 55;
    hb.connect(heartGain); hb.start();
  } catch { AC = null; }
}
function blip(freq, dur = 0.12, vol = 0.15) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
  o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
}
function footstep(inPool) {
  if (!AC) return;
  const len = AC.sampleRate * (inPool ? 0.18 : 0.07);
  const buf = AC.createBuffer(1, len, AC.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = AC.createBufferSource(); src.buffer = buf;
  const f = AC.createBiquadFilter(); f.type = 'lowpass';
  f.frequency.value = inPool ? 500 : 300;
  const g = AC.createGain(); g.gain.value = inPool ? 0.35 : 0.12;
  src.connect(f); f.connect(g); g.connect(AC.destination); src.start();
}
function sting() { // the catch
  if (!AC) return;
  for (const [f, t] of [[220, 0], [233, 0.05], [110, 0.1]]) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sawtooth'; o.frequency.value = f;
    g.gain.setValueAtTime(0.22, AC.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + t + 0.7);
    o.connect(g); g.connect(AC.destination); o.start(AC.currentTime + t); o.stop(AC.currentTime + t + 0.8);
  }
}

// --------------------------------------------------------------------- HUD
const $ = (id) => document.getElementById(id);
const hud = {
  bottles: $('bottles'), stamina: $('stamina-fill'), sanity: $('sanity-fill'),
  objective: $('objective'), toast: $('toast'), vignette: $('vignette'),
  jumpscare: $('jumpscare'), start: $('start'), win: $('win'),
  winStats: $('win-stats'), dead: $('dead-count'),
};
let collected = 0, deaths = 0, startTime = 0, playing = false, won = false;
let stamina = 100, sanity = 100, sanityRegenTimer = 0;
function toast(msg, ms = 3500) {
  hud.toast.textContent = msg; hud.toast.style.opacity = 1;
  clearTimeout(toast._t); toast._t = setTimeout(() => { hud.toast.style.opacity = 0; }, ms);
}
function updateHUD() {
  hud.bottles.textContent = `Almond Water  ${collected} / 8`;
  hud.stamina.style.width = `${stamina}%`;
  hud.sanity.style.width = `${sanity}%`;
  hud.dead.textContent = deaths;
  hud.objective.textContent = won ? 'You escaped.' :
    collected >= 8 ? 'All 8 collected — find the humming white door.' :
    'Find 8 bottles of Almond Water. Do not let it touch you.';
  hud.vignette.style.opacity = String(Math.max(0, (55 - sanity) / 55) * 0.7);
}

// ------------------------------------------------------------------- input
const keys = {};
let yaw = 0, pitch = 0;
const spawnP = cellToWorld(map.spawn.x, map.spawn.y);
const player = {
  pos: new THREE.Vector3(spawnP.x, 1.7, spawnP.z),
  vel: new THREE.Vector3(),
};
yaw = Math.PI * 0.75; // face into the maze, not the wall

document.addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'KeyP') togglePause(); });
document.addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('click', () => {
  if (!playing || won) return;
  initAudio(); if (AC && AC.state === 'suspended') AC.resume();
  canvas.requestPointerLock();
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  yaw -= e.movementX * 0.0022;
  pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.0022, -1.45, 1.45);
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && playing && !won) togglePause(true);
});

// Touch controls: left half = move stick, right half = look.
const touch = { moveId: null, lookId: null, mx: 0, my: 0, lx: 0, ly: 0 };
canvas.addEventListener('touchstart', (e) => {
  initAudio();
  for (const t of e.changedTouches) {
    if (t.clientX < window.innerWidth / 2 && touch.moveId === null) {
      touch.moveId = t.identifier; touch.mx = t.clientX; touch.my = t.clientY;
    } else if (touch.lookId === null) {
      touch.lookId = t.identifier; touch.lx = t.clientX; touch.ly = t.clientY;
    }
  }
  e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touch.lookId) {
      yaw -= (t.clientX - touch.lx) * 0.005;
      pitch = THREE.MathUtils.clamp(pitch - (t.clientY - touch.ly) * 0.005, -1.45, 1.45);
      touch.lx = t.clientX; touch.ly = t.clientY;
    }
    if (t.identifier === touch.moveId) {
      touch._dx = (t.clientX - touch.mx) / 60;
      touch._dy = (t.clientY - touch.my) / 60;
    }
  }
  e.preventDefault();
}, { passive: false });
const endTouch = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touch.moveId) { touch.moveId = null; touch._dx = 0; touch._dy = 0; }
    if (t.identifier === touch.lookId) touch.lookId = null;
  }
};
canvas.addEventListener('touchend', endTouch);
canvas.addEventListener('touchcancel', endTouch);

let paused = false;
function togglePause(force) {
  paused = force !== undefined ? force : !paused;
  $('pause').style.display = paused ? 'flex' : 'none';
  if (paused && document.pointerLockElement === canvas) document.exitPointerLock();
}
$('resume').addEventListener('click', () => { togglePause(false); canvas.requestPointerLock(); });

// ------------------------------------------------------------------ helpers
function collides(x, z) {
  const r = 0.35;
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
    const c = worldToCell(x + dx, z + dz);
    if (!isWalkable(map, c.x, c.y)) return true;
  }
  return false;
}
function hasLOS(ax, az, bx, bz) { // grid DDA line-of-sight
  const dx = bx - ax, dz = bz - az, dist = Math.hypot(dx, dz);
  const steps = Math.ceil(dist / 0.4);
  for (let i = 1; i < steps; i++) {
    const c = worldToCell(ax + (dx * i) / steps, az + (dz * i) / steps);
    if (!isWalkable(map, c.x, c.y)) return false;
  }
  return true;
}
function randomFloorCell(minDistFromPlayer) {
  for (let t = 0; t < 60; t++) {
    const x = 2 + Math.floor(Math.random() * (W - 4));
    const y = 2 + Math.floor(Math.random() * (H - 4));
    if (!isWalkable(map, x, y)) continue;
    const p = cellToWorld(x, y);
    if (Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < minDistFromPlayer) continue;
    return { x, y };
  }
  return map.entitySpawn;
}
function respawnPlayer() {
  const cell = randomFloorCell(25);
  const p = cellToWorld(cell.x, cell.y);
  player.pos.set(p.x, 1.7, p.z);
  player.vel.set(0, 0, 0);
  yaw = Math.random() * Math.PI * 2;
  sanity = 60;
}

// --------------------------------------------------------------------- loop
const clock = new THREE.Clock();
let bobPhase = 0, stepTimer = 0, flickerTimer = 0, elapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!playing || paused || won) { renderer.render(scene, camera); return; }
  elapsed += dt;

  // --- movement
  const sprinting = (keys.ShiftLeft || keys.ShiftRight) && stamina > 1;
  const cell = worldToCell(player.pos.x, player.pos.z);
  const inPool = isPool(map, cell.x, cell.y);
  const baseSpeed = inPool ? 1.9 : sprinting ? 5.4 : 3.3;
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz -= 1;
  if (keys.KeyS || keys.ArrowDown) iz += 1;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  if (touch.moveId !== null) { ix += touch._dx || 0; iz += touch._dy || 0; }
  const len = Math.hypot(ix, iz) || 1;
  ix /= len; iz /= len;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const vx = (ix * cos - iz * sin) * baseSpeed;
  const vz = (ix * sin + iz * cos) * baseSpeed;
  const moving = Math.hypot(ix, iz) > 0.1;
  player.vel.x += (vx - player.vel.x) * Math.min(1, dt * 10);
  player.vel.z += (vz - player.vel.z) * Math.min(1, dt * 10);
  const nx = player.pos.x + player.vel.x * dt;
  const nz = player.pos.z + player.vel.z * dt;
  if (!collides(nx, player.pos.z)) player.pos.x = nx;
  if (!collides(player.pos.x, nz)) player.pos.z = nz;

  if (sprinting && moving) stamina = Math.max(0, stamina - 22 * dt);
  else stamina = Math.min(100, stamina + (moving ? 8 : 16) * dt);

  // head bob + footsteps
  if (moving) {
    bobPhase += dt * (sprinting ? 11 : 8);
    stepTimer -= dt;
    if (stepTimer <= 0) { footstep(inPool); stepTimer = sprinting ? 0.32 : 0.45; }
  }
  camera.position.set(
    player.pos.x,
    1.7 + Math.sin(bobPhase * 2) * 0.045,
    player.pos.z);
  camera.rotation.set(pitch, yaw, 0);
  playerLight.position.set(player.pos.x, 2.85, player.pos.z);

  // --- sanity: drains near the entity, recovers slowly otherwise
  const eDist = Math.hypot(entity.position.x - player.pos.x, entity.position.z - player.pos.z);
  if (eDist < 12) sanity = Math.max(0, sanity - (14 - eDist) * 0.9 * dt);
  else if (sanityRegenTimer <= 0) sanity = Math.min(100, sanity + 1.1 * dt);
  if (sanityRegenTimer > 0) sanityRegenTimer -= dt;
  if (AC) {
    whisperGain.gain.value = Math.max(0, (50 - sanity) / 50) * 0.05;
    heartGain.gain.value = eDist < 14 ? (14 - eDist) / 14 * 0.09 * (0.6 + 0.4 * Math.sin(elapsed * 6)) : 0;
  }

  // --- fluorescent flicker
  flickerTimer -= dt;
  if (flickerTimer <= 0) {
    flickerPanels.visible = Math.random() > 0.12;
    playerLight.intensity = 22 * (0.92 + Math.random() * 0.12);
    flickerTimer = 0.08 + Math.random() * 0.25;
  }
  for (const m of poolMeshes) m.material.opacity = 0.68 + Math.sin(elapsed * 0.7) * 0.05;

  // --- bottles: bob, spin, pick up on touch
  for (const b of bottles) {
    if (b.userData.taken) continue;
    b.rotation.y += dt * 0.8;
    b.position.y = Math.sin(elapsed * 2 + b.userData.phase) * 0.08;
    if (Math.hypot(b.position.x - player.pos.x, b.position.z - player.pos.z) < 1.3) {
      b.userData.taken = true; b.visible = false;
      collected++; blip(660, 0.15, 0.2); setTimeout(() => blip(880, 0.2, 0.2), 90);
      sanity = Math.min(100, sanity + 12); sanityRegenTimer = 5;
      toast(collected >= 8
        ? 'That was the last one. Something is humming, far away… find the white door.'
        : `Almond Water ${collected}/8 — it tastes like safety.`);
      if (collected >= 8) {
        exitCell = randomFloorCell(30);
        const p = cellToWorld(exitCell.x, exitCell.y);
        exitDoor.position.set(p.x, 0, p.z);
        exitDoor.visible = true;
      }
      updateHUD();
    }
  }

  // --- exit door
  if (exitDoor.visible && Math.hypot(exitDoor.position.x - player.pos.x, exitDoor.position.z - player.pos.z) < 2) {
    winGame();
  }

  // --- entity AI
  entityState.teleportIn -= dt;
  if (entityState.teleportIn <= 0) { // it appears unpredictably, elsewhere
    const c = randomFloorCell(16);
    placeEntityAt(c);
    entityState.teleportIn = 20 + Math.random() * 18;
    if (eDist < 20) toast('You hear something move behind the walls.');
  }
  const los = eDist < 18 && hasLOS(player.pos.x, player.pos.z, entity.position.x, entity.position.z);
  if (los) {
    entityState.mode = 'hunt'; entityState.lastSeen = elapsed;
    entityState.speed = 3.6;
  } else if (entityState.mode === 'hunt' && elapsed - entityState.lastSeen > 4) {
    entityState.mode = 'wander'; entityState.speed = 1.7;
  }
  entityState.retargetIn -= dt;
  if (entityState.retargetIn <= 0) {
    const pc = worldToCell(player.pos.x, player.pos.z);
    const ec = worldToCell(entity.position.x, entity.position.z);
    const target = entityState.mode === 'hunt' ? pc
      : (Math.random() < 0.4 ? pc : randomFloorCell(0));
    entityState.path = findPath(map, ec.x, ec.y, target.x, target.y);
    entityState.retargetIn = entityState.mode === 'hunt' ? 0.5 : 2.5;
  }
  if (entityState.path.length) {
    const next = entityState.path[0];
    const p = cellToWorld(next.x, next.y);
    const dx = p.x - entity.position.x, dz = p.z - entity.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.3) entityState.path.shift();
    else {
      entity.position.x += (dx / d) * entityState.speed * dt;
      entity.position.z += (dz / d) * entityState.speed * dt;
      entity.rotation.y = Math.atan2(dx, dz);
    }
  }
  // it sways; it is wrong in a way you can feel before you see it
  entity.position.y = Math.sin(elapsed * 1.4) * 0.05;
  entity.rotation.z = Math.sin(elapsed * 0.9) * 0.06;

  // --- caught
  if (eDist < 1.6) {
    deaths++; sting();
    hud.jumpscare.style.opacity = 1;
    setTimeout(() => { hud.jumpscare.style.opacity = 0; }, 1100);
    // lose one bottle — it drops where you were taken
    if (collected > 0) {
      collected--;
      const lost = bottles.find((b) => b.userData.taken);
      if (lost) { lost.userData.taken = false; lost.visible = true; }
    }
    respawnPlayer();
    placeEntityAt(randomFloorCell(20));
    entityState.teleportIn = 26;
    toast('It found you. You wake up somewhere else, one bottle lighter.');
    updateHUD();
  }

  updateHUD();
  renderer.render(scene, camera);
}

function winGame() {
  won = true;
  const mins = Math.floor(elapsed / 60), secs = Math.floor(elapsed % 60);
  hud.winStats.textContent =
    `Escaped in ${mins}:${String(secs).padStart(2, '0')} — caught ${deaths} time${deaths === 1 ? '' : 's'}. The humming stops. You are out. (Probably.)`;
  hud.win.style.display = 'flex';
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  blip(523, 0.3, 0.2); setTimeout(() => blip(784, 0.4, 0.2), 200);
}
$('again').addEventListener('click', () => location.reload());

// -------------------------------------------------------------------- start
$('enter').addEventListener('click', () => {
  initAudio(); if (AC && AC.state === 'suspended') AC.resume();
  hud.start.style.display = 'none';
  playing = true; startTime = performance.now();
  canvas.requestPointerLock();
  toast('Level 0 — “The Lobby”. Find 8 Almond Waters. Listen for the hum.', 5000);
  updateHUD();
  animate();
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
updateHUD();
renderer.render(scene, camera); // paint the maze behind the title screen
