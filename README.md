# The Backrooms — Level 0

A playable 3D exploration game inspired by the Backrooms. First person,
browser-based, built with [Three.js](https://threejs.org/) (vendored in
`vendor/`, no CDN needed). Optimized for low-end devices: no shadows, one
dynamic light, instanced geometry, procedural textures and audio — zero
external assets.

## Play it

Open **`index.html`** — or serve the folder and open it in a browser:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

GitHub Pages: enable Pages on this repo (Settings → Pages → Deploy from
branch → `main`, `/ (root)`) and the game is live at
`https://pale-john1960.github.io/backrooms-game/`.

**Controls:** WASD move · Mouse look (click to capture) · SHIFT sprint ·
P pause. Touch: left half of the screen moves, right half looks.
Walk into a bottle to pick it up.

## The game

- **The maze is pre-generated, not random per run.** `src/mapgen.js`
  builds the whole layout once from a fixed seed (1337): 16 large empty
  rooms, halls, a narrow pipe-lined service corridor, 2 stairwells that
  lead nowhere, and 3 flooded areas. Every visit is the same maze, so it
  feels like a real (if impossible) building — and you can learn it, which
  is the only advantage you get.
- **Objective:** find **8 bottles of Almond Water** scattered through the
  rooms, then find the humming white door that appears and walk through it.
- **The entity:** a tall dark figure with white eyes. It wanders, and it
  *appears unpredictably* — every 20–40 seconds it relocates somewhere
  else in the maze. If it sees you it hunts you. If it catches you, you
  wake up in a different room, one bottle lighter.
- **Survival:** sprinting drains stamina; being near the entity drains
  sanity. Low sanity makes the lights flicker harder and the whispers
  louder. Almond Water restores a little sanity.
- **Atmosphere:** mono-yellow wallpaper, moist carpet, fluorescent hum,
  flickering panels, fog, and almost nothing else. The pools slow you down
  and make you loud.

## Files

| File | What it is |
| --- | --- |
| `index.html` | Page, HUD, title / pause / win screens |
| `src/main.js` | Game: rendering, player, entity AI, audio, HUD |
| `src/mapgen.js` | Deterministic maze generation + BFS pathfinding |
| `src/mapgen.js` (seed 1337) | The pre-generated layout — same every load |
| `vendor/three.module.min.js` | Three.js r160, vendored so the game works offline |
| `test/mapgen.test.mjs` | Map tests: determinism, connectivity, placements |

## Tests

```sh
node test/mapgen.test.mjs
# OK rooms=16 floor=929 reachable=929 path=56 bottles=8 pools=3
```

The test asserts the maze is deterministic across runs, every floor cell
is reachable from spawn, all 8 bottles sit on dry floor, and a path exists
from the player spawn to the entity spawn.

## Performance notes

- Walls, ceiling panels and pillars are `InstancedMesh` (one draw call
  each); the floor and ceiling are single planes.
- Lighting is one hemisphere light + one point light that follows the
  player. The fluorescent panels are emissive, not real lights.
- Pixel ratio is capped at 1.5, antialiasing is off, textures are
  256×256 canvas-generated.
- No build step, no dependencies to install.
