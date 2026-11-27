// Backrooms — deterministic, pre-generated map.
// The layout is generated ONCE from a fixed seed (1337), so every player
// explores the same handcrafted-feeling maze. Nothing is re-rolled at
// runtime: the rooms, halls, stairwells, pools and item spots below are
// identical on every load, which is what makes the place feel like a real
// (if impossible) building instead of a random dungeon.
//
// Run `node test/mapgen.test.mjs` to verify connectivity and placement.

export const SEED = 1337;
export const CELL = 4; // metres per grid cell
export const W = 46;
export const H = 46;

export const WALL = 1;
export const FLOOR = 0;
export const POOL = 2; // flooded floor — walkable, but slow and loud

// Deterministic PRNG (mulberry32). Fixed seed => fixed map.
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rectsOverlap(a, b, gap = 1) {
  return a.x - gap < b.x + b.w && a.x + a.w + gap > b.x &&
         a.y - gap < b.y + b.h && a.y + a.h + gap > b.y;
}

export function generateMap(seed = SEED) {
  const rand = mulberry32(seed);
  const grid = Array.from({ length: H }, () => new Array(W).fill(WALL));

  // --- Rooms: large, empty, repetitive — the Backrooms' signature. ---
  const rooms = [];
  let attempts = 0;
  while (rooms.length < 16 && attempts < 400) {
    attempts++;
    const w = 5 + Math.floor(rand() * 6); // 5..10 cells
    const h = 5 + Math.floor(rand() * 5); // 5..9 cells
    const x = 2 + Math.floor(rand() * (W - w - 4));
    const y = 2 + Math.floor(rand() * (H - h - 4));
    const r = { x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) };
    if (rooms.some((o) => rectsOverlap(r, o))) continue;
    rooms.push(r);
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) grid[j][i] = FLOOR;
  }

  // --- Halls: L-shaped corridors linking rooms in a chain, plus loops. ---
  const carveH = (x0, x1, y) => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
      if (y > 0 && y < H - 1 && x > 0 && x < W - 1) grid[y][x] = FLOOR;
  };
  const carveV = (y0, y1, x) => {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      if (y > 0 && y < H - 1 && x > 0 && x < W - 1) grid[y][x] = FLOOR;
  };
  const connect = (a, b) => {
    if (rand() < 0.5) { carveH(a.cx, b.cx, a.cy); carveV(a.cy, b.cy, b.cx); }
    else { carveV(a.cy, b.cy, a.cx); carveH(a.cx, b.cx, b.cy); }
  };
  for (let i = 1; i < rooms.length; i++) connect(rooms[i - 1], rooms[i]);
  // A few extra loops so the maze is disorienting, not a single line.
  for (let i = 0; i < 5; i++) {
    const a = rooms[Math.floor(rand() * rooms.length)];
    const b = rooms[Math.floor(rand() * rooms.length)];
    if (a !== b) connect(a, b);
  }

  // --- Service corridor: one long, narrow, pipe-lined spine. ---
  const svcY = H - 4;
  carveH(2, W - 3, svcY);
  carveV(2, svcY, 3);

  // --- Stairwells: two rooms get a descending stair prop (visual + audio
  // cue). They lead nowhere — in the Backrooms, stairs just lead to more
  // rooms. Their cells stay walkable floor. ---
  const stairwells = [];
  const stairRooms = [rooms[3], rooms[rooms.length - 3]].filter(Boolean);
  for (const r of stairRooms) {
    stairwells.push({ x: r.x + 1, y: r.y + 1, w: 3, h: Math.min(4, r.h - 2) });
  }

  // --- Flooded areas: three rooms get a shallow pool. ---
  const pools = [];
  const poolRooms = rooms.filter((r) => !stairRooms.includes(r));
  for (let i = 0; i < 3 && poolRooms.length; i++) {
    const r = poolRooms.splice(Math.floor(rand() * poolRooms.length), 1)[0];
    const pw = Math.max(2, r.w - 3), ph = Math.max(2, r.h - 3);
    const px = r.x + 1 + Math.floor(rand() * Math.max(1, r.w - pw - 1));
    const py = r.y + 1 + Math.floor(rand() * Math.max(1, r.h - ph - 1));
    const pool = { x: px, y: py, w: pw, h: ph };
    pools.push(pool);
    for (let j = py; j < py + ph; j++)
      for (let k = px; k < px + pw; k++) grid[j][k] = POOL;
  }

  // --- Spawns: player in one corner room, entity in the far corner. ---
  const byDist = [...rooms].sort((a, b) =>
    (a.cx * a.cx + a.cy * a.cy) - (b.cx * b.cx + b.cy * b.cy));
  const spawnRoom = byDist[0];
  const entityRoom = byDist[byDist.length - 1];
  const spawn = { x: spawnRoom.cx, y: spawnRoom.cy };
  const entitySpawn = { x: entityRoom.cx, y: entityRoom.cy };

  // --- Collectibles: 8 Almond Water bottles, one per room, never in the
  // spawn room, never in a pool. ---
  const bottles = [];
  const shuffled = [...rooms].filter((r) => r !== spawnRoom)
    .sort(() => rand() - 0.5);
  for (const r of shuffled) {
    if (bottles.length >= 8) break;
    let bx = r.cx, by = r.cy, ok = false;
    for (let t = 0; t < 20 && !ok; t++) {
      bx = r.x + 1 + Math.floor(rand() * Math.max(1, r.w - 2));
      by = r.y + 1 + Math.floor(rand() * Math.max(1, r.h - 2));
      ok = grid[by][bx] === FLOOR &&
        !bottles.some((b) => b.x === bx && b.y === by);
    }
    if (ok) bottles.push({ x: bx, y: by });
  }

  return { seed, W, H, CELL, grid, rooms, pools, stairwells, spawn, entitySpawn, bottles };
}

export function isWalkable(map, x, y) {
  return x >= 0 && y >= 0 && x < map.W && y < map.H && map.grid[y][x] !== WALL;
}
export function isPool(map, x, y) {
  return x >= 0 && y >= 0 && x < map.W && y < map.H && map.grid[y][x] === POOL;
}

// BFS shortest path on the grid (entity pathfinding). Returns a list of
// {x, y} cells from start (exclusive) to goal (inclusive), or [] if none.
export function findPath(map, sx, sy, gx, gy) {
  if (!isWalkable(map, gx, gy)) return [];
  const key = (x, y) => y * map.W + x;
  const prev = new Map();
  const seen = new Set([key(sx, sy)]);
  const q = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.shift();
    if (x === gx && y === gy) {
      const path = [];
      let k = key(x, y);
      while (k !== key(sx, sy)) {
        path.unshift({ x: k % map.W, y: Math.floor(k / map.W) });
        k = prev.get(k);
      }
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (isWalkable(map, nx, ny) && !seen.has(key(nx, ny))) {
        seen.add(key(nx, ny));
        prev.set(key(nx, ny), key(x, y));
        q.push([nx, ny]);
      }
    }
  }
  return [];
}

// How many floor cells are reachable from the player spawn (connectivity).
export function reachableCount(map) {
  const seen = new Set();
  const q = [[map.spawn.x, map.spawn.y]];
  seen.add(map.spawn.y * map.W + map.spawn.x);
  while (q.length) {
    const [x, y] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = ny * map.W + nx;
      if (isWalkable(map, nx, ny) && !seen.has(k)) { seen.add(k); q.push([nx, ny]); }
    }
  }
  return seen.size;
}
export function floorCount(map) {
  let n = 0;
  for (let y = 0; y < map.H; y++)
    for (let x = 0; x < map.W; x++) if (map.grid[y][x] !== WALL) n++;
  return n;
}
