# Escape Lava 3D — contract for everyone who writes code here

A 3D browser game for Erik, 8. It is a New Year present from his dad, built on the ideas Erik asked for in the old 2D game in `../src`.
The bar: an 8-year-old who plays Minecraft and Roblox says «вау» in the first ten seconds and asks for “one more round”.

## The world
A small volcanic island. Under it sleeps **Магнус**, a giant made of lava. He wakes up, and the lava starts to rise.
The island is the menu: the player runs around it and jumps into portals. Each old mode is now a 3D world:

| id | Name | Old modes it replaces | One line |
|---|---|---|---|
| `hub` | Остров | menu | explore, shop, New Year tree, dragon nest, portals |
| `tower` | Башня | tower, daily, endless | climb an obby while lava rises; race bots |
| `slope` | Склон | slope, 2.5D runner and race | hoverboard race down the volcano with items, lava avalanche behind |
| `arena` | Арена | quick match, championship, local versus | team fights 1–4 vs 1–4, knock rivals into the lava, cup |
| `flood` | Потоп | workshop | blocks: dig, build and survive the lava that really flows |
| `dragon` | Дракон | 2.5D dragon boss | beat the dragon, tame it, ride it against Magnus |

Erik's own rules (binding): bots are smart, even Legends must be hard · coins buy everything, no ads, no real money · Russian and English both complete ·
the name is **Escape Lava**, the word “skibidi” appears nowhere · realistic light and materials · armour can be upgraded forever · championship · skins and decorations with names.

## Tone and look
- Heroic, funny, never babyish and never scary-gory. No blood: hits make sparks, stars and lava splashes. Text is short; Erik reads, but not walls of text.
- Models are KayKit (one style, CC0) lit richly: warm sun, long shadows, bloom on lava only, orange light from below when lava is near, volumetric-looking smoke and embers. Dark basalt + glowing orange, with teal/green life and white snow as contrast. Avoid flat evenly-lit scenes and avoid purple gradients.
- Fonts: `Dela Gothic One` for titles and numbers, `Onest Variable` for the rest. Both have Cyrillic. No emoji in the UI; draw icons as SVG.
- Everything moves a little: ease, overshoot, squash. Every action has a sound and something visible.

## Tech
Three.js r187 (WebGL2, `WebGLRenderer`), `postprocessing`, Rapier (Rust → WASM), TypeScript strict, Vite. No other runtime dependency without asking the lead.
Units: 1 unit ≈ 1 KayKit unit. A hero is **2.4 units tall**, radius 0.5. Y is up. Heroes face **+Z** at rotation 0. Tiles are 4×1×4 or 2×2×2.
Physics runs at a fixed 60 Hz (`fixedUpdate`), drawing at the display's rate (`update(dt, alpha)`).

### Speed budget (as smooth as Minecraft)
Target machine: a laptop with integrated graphics (Adreno X1 / Intel Xe) at 1080p, 60 fps on `high`. School laptop at 60 fps on `low`.
Per frame: **< 200 draw calls, < 500k triangles, < 4 ms of our JavaScript**, one 2048 shadow map. So:
- Same model many times → `InstancedMesh` (`assets.instanced`). Static scenery that never moves → merge (`assets.merged`).
- Never allocate in `fixedUpdate`/`update`: reuse vectors, no `new`, no `.map/.filter`, no closures per frame.
- Never create materials or geometries during play. Pool. Pre-warm shaders in `init` (the app calls `renderer.compileAsync` after `init`).
- At most 3 real `PointLight`s in a scene, no shadow from them. Glow comes from emissive + bloom + the lava light in the material patch.

### Files and owners
Edit only files you own. Need a change elsewhere? Say so in your final report, or if it blocks you, add the smallest possible thing and report it.
`src/core/types.ts` is the law. `src/core/{math,i18n}.ts` are ready to use.

| Path | What |
|---|---|
| `src/core/{engine,physics,input,app}.ts`, `src/game/{character,motor,camera,combat,kit,bots}.ts`, `src/main.ts`, `tools/shot.mjs` | lead |
| `src/core/assets.ts`, `src/core/audio.ts`, `tools/build-assets.mjs`, `public/assets/**`, `public/audio/**` | assets |
| `src/fx/**` | fx |
| `src/ui/**`, `src/core/save.ts`, `index.html` | ui |
| `src/creatures/**`, then `src/modes/dragon/**` | creatures |
| `src/voxel/**`, then `src/modes/flood/**` | voxel |
| `src/modes/<id>/**` | that mode's owner |

Each mode lives in `src/modes/<id>/index.ts` and has `export function create(): GameMode`. It is loaded lazily, so a broken mode never breaks the others.
Strings: `defineStrings` from `core/i18n` in a `strings.ts` beside the code. Never a visible literal in code.

### Working and checking
- You work in your own git worktree on your own branch. Start with `cd 3d && mise exec -- npm ci`. Node is always `mise exec -- node` / `mise exec -- npx`, run from `3d/`.
- Run your own dev server on the port given in your task, in the background: `mise exec -- npx vite --port <port> --strictPort --host 127.0.0.1`. HMR is off; reload to see changes. Stop it when you are done.
- Put a sandbox page in `3d/` as `<name>-lab.html` with its script in your folder, so your module can be seen on its own.
- `EL3D_URL=http://127.0.0.1:<port>/ mise exec -- node tools/shot.mjs --help` drives a headless Chrome on the real GPU: keys, mouse, screenshots, console errors, `window.__game` state and frame timing. **Look at every screenshot you take** with the Read tool; a path is not a look. Judge it as a demanding art director would, then fix what is weak and look again.
- One Chrome at a time per person, each run under 60 s. Others share this GPU, so do not trust a single fps number: compare CPU ms, draw calls and triangles.
- `mise exec -- npx tsc --noEmit -p .` must be clean for your files. Other people's files do not exist in your worktree yet: where you import a module that is not there, code against the API below and use a tiny stand-in inside your own lab page only.
- Commit your work on your branch, in small steps, ending each message with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not push. Do not touch anything outside `3d/`.
- Leave nothing running and no temporary files in the tree.

### Final report
Short: branch name and head commit, what works, how you checked it, what is not done or not verified, what you need from others, the public API if it differs from this file.

---

## Module APIs

### `core/assets.ts` — `class Assets`
```ts
type PackId = 'heroes'|'skeletons'|'weapons'|'platformer'|'nature'|'dungeon'|'holiday'|'blocks'|'resources';
load(packs: PackId[], onProgress?: (p: number) => void): Promise<void>;   // cached; safe to call again
model(name: string): THREE.Object3D;                 // new instance sharing geometry + material
part(name: string): { geometry: THREE.BufferGeometry; material: THREE.Material; size: THREE.Vector3; min: THREE.Vector3; max: THREE.Vector3 };
instanced(name: string, count: number): THREE.InstancedMesh;       // count matrices at identity, castShadow+receiveShadow on
merged(items: { name: string; matrix: THREE.Matrix4 }[]): THREE.Mesh[];  // static batch, one mesh per material
hero(id: HeroId): THREE.Object3D;                    // SkeletonUtils clone, own skeleton, material cloned so a skin can recolour it
clips(rig: 'medium'|'large'): Map<string, THREE.AnimationClip>;
names(pack: PackId): string[];
type HeroId = 'knight'|'barbarian'|'mage'|'rogue'|'rogue_hooded'|'ranger'|'engineer'|'druid'|'skeleton_warrior'|'skeleton_rogue'|'skeleton_minion'|'skeleton_mage'|'necromancer'|'barbarian_large'|'golem';
```
Names are KayKit file names without extension: `platform_4x4x1_blue`, `Tree_1_A`, `sword_A`. Node materials go through `patchMaterial` from `fx/materials`.

### `core/audio.ts` — `class AudioBus`
```ts
unlock(): void;                                       // first click or key
sfx(name: SfxName, o?: { volume?: number; pitch?: number; at?: THREE.Vector3; jitter?: number }): void;  // `at` = 3D position
loop(name: SfxName, o?: { volume?: number; at?: THREE.Vector3 }): { volume(v: number): void; pitch(p: number): void; move(p: THREE.Vector3): void; stop(fade?: number): void };
music(name: MusicName | null, fade?: number): void;
listener(pos: THREE.Vector3, forward: THREE.Vector3): void;
setVolumes(v: { music: number; sfx: number }): void;
duck(amount: number, seconds: number): void;
```

### `core/save.ts` — `class Save`
```ts
data: SaveData;               // coins, name, owned/equipped skins, decorations, weapons, armour level, settings, records, stars, flags
addCoins(n): void; spend(n): boolean; commit(): void; on(f): () => void;
record(board: string, value: number, better: 'low'|'high'): boolean;   // true when it is a new best
stars(mode: ModeId, level: number): number;
```
First start imports coins, skins, decorations and name from the old game (`localStorage` keys `escape_lava_data`, `escape_lava_profile_v1`, same origin on GitHub Pages). Never write to the old keys.

### `fx/fx.ts` — `class Fx` (one per scene)
```ts
new Fx(scene: THREE.Scene, quality: QualitySettings)
environment(preset: EnvPreset): void;                 // sky, sun + shadow, fog, image light. Presets: 'islandDay'|'sunset'|'volcano'|'night'|'snow'|'crater'
sun: THREE.DirectionalLight; followShadow(target: THREE.Vector3): void;
createLava(o: LavaOptions): Lava;                      // Lava: mesh, level (y), heightAt(x,z), setLevel(), splash(pos, power), update()
burst(name: BurstName, pos: THREE.Vector3, o?: { count?: number; dir?: THREE.Vector3; color?: THREE.ColorRepresentation; scale?: number }): void;
emitter(name: EmitterName, o?): Emitter;               // Emitter: position, rate, active, stop()
ring(pos, o?): void;  decal(pos, normal, o?): void;    // shock ring; scorch mark
trail(o?): Trail;                                      // ribbon behind weapons, boards, dashes: push(a, b), clear()
update(dt: number, camera: THREE.Camera): void;        // called by the app
```
`fx/post.ts` — `class Post` used by the engine: `new Post(renderer, quality)`, `render(scene, views, dt)`, `setSize(w,h,pixelRatio)`, `setQuality(q)`, `pulse({ flash?, chroma?, vignette?, color? }, seconds)`, `heat` 0..1.
`fx/materials.ts` — `patchMaterial(mat)`: orange light from the lava below (`lavaUniforms.level/color/strength`), rim light, optional snow on top faces, hit-flash via `userData`.

### `ui/ui.ts` — `class Ui` (DOM over the canvas)
```ts
hud: Hud;                                             // per-mode HUD widgets, see below
toast(text, o?: { icon?: IconName; tone?: 'good'|'bad'|'info' }): void;
banner(text, o?: { sub?: string; tone?: 'lava'|'ice'|'gold'; seconds?: number }): void;   // big text across the screen
countdown(): Promise<void>;                            // 3 · 2 · 1 · БЕГИ!
say(name: string, text: string, o?: { portrait?: string; seconds?: number }): void;        // speech line at the bottom
prompt(text | null): void;                             // “E — войти в портал”
// Hud widgets return handles with set(...) and remove(): bar(), counter(), timer(), place(), hearts(), minimapLine(), teams(), item(), crosshair()
```
App-level screens (title, loading, pause, result, mode setup, shop, wardrobe, settings, records) are also in `src/ui/` and are opened by the app or by the island.

### Lead's modules (written and tried out; read the source, each file explains itself)
| File | Use |
|---|---|
| `core/engine.ts` | `engine.setViews([cam])` or two cameras = split screen; `time`, `slowmo`, `hitStop`, `shake`, `post.pulse` |
| `core/physics.ts` | `box/cylinder/mesh/hull/mover/dynamic`, `cast`, `sweepBall`, `overlapsBall`, `Tag` (surface, grip, bounce, belt, onStand, noGrab) |
| `core/input.ts` | `input.player(0|1)`, `readIntent(player, camera.yaw, intent)` in `fixedUpdate`; buttons are consumed by reading |
| `game/hero.ts` | `new Hero(ctx, { at, skin, decorations, view })` = motor + character + camera + footsteps, dust, sounds. People have `view: 0|1`, bots do not |
| `game/motor.ts` | running 9.2 u/s, jump ≈ 2.9 up / 6.5 across, double jump ≈ 5 / 11.5, dash ≈ +4, ledge grab, `knock`, `bounce`, `teleport`, `separate()`; bots use exactly the same |
| `game/camera.ts` | `FollowCamera`: turns by itself for children who only use the keyboard, `focus`, `autoPitch`, `rush` |
| `game/combat.ts` | `Combat.add/control/step/aim`, `Fighter` (hp, armour layer, guard, combos, charged spin, falling smash), `targets` for bosses and crates |
| `game/loadout.ts` | `weaponFor(save.data.equipped.weapon)`, `shieldFor(save)` |
| `game/bots.ts` | `SKILL[1..5]`, `rankName`, `botCast` |
| `game/kit.ts` | level pieces with colliders: `put`, `moving`, `turning`, `crumble`, `pad`, `hammer`, `roller`, `saw`, `spikes`, coins; machines are pure functions of `kit.time`, so a bot can look into the future; call `finish()` once |
| `core/app.ts` | builds a mode in a fresh world, loading, pause, results. `ctx.finish(result)` pays coins, records, stars. `ctx.again` is true when the same mode and level were on the screen just before: cut fly-overs and speeches to a glance. `mode.earned?()` = coins picked up in a round that is still going; they are paid when the player leaves halfway |
| `modes/lab/index.ts` | **the example to copy**: a complete tiny mode with a hero, bots, machines, split screen |

Order inside `fixedUpdate`: `kit.step(dt)` and your own movers → `combat.step` → for every hero: intent → `combat.control` → `motor.step` → `separate(motors)` → `kit.touch(dt)`. Inside `update`: cameras → `hero.draw` → `kit.update` → HUD.
Weapon ids, skins, boards and prices are in `core/catalog.ts`; the save in `core/save.ts`.

### Growing in parallel
The branch `feat/escape-lava-3d` is where everything comes together. `src/fx/*`, `src/ui/ui.ts`, `src/core/audio.ts`, `src/core/shell.ts` and `index.html` there may still be **stand-ins** (plain light, flat orange lava, silent audio, no UI). Never edit them and do not judge the final look by them. When you are told the real ones have landed, commit and run `git merge feat/escape-lava-3d`, then tune light, effects, sound and HUD with the real thing. Code against the APIs in this file from the start, so nothing has to change.
Run a mode directly: `/?mode=<id>&level=1&difficulty=3&players=1&seed=1`. `window.__game.app` is the App; `__game.ff(seconds)` simulates without drawing, thousands of times faster than playing.

### Setup options, records, results (fixed names)
| Mode | `setup` the mode receives | record boards |
|---|---|---|
| tower | `variant` levels / endless / daily, `level` 1–12, `difficulty`, `players`, `seed` | `tower.l1`…, `tower.endless` (metres), `tower.daily.<yyyy-m-d>` (use `today()` from `ui/screens/setup`) |
| slope | `variant` race / endless, `track` 1–3 (= `level`), `difficulty`, `players` | `slope.t1`…, `slope.endless` (metres) |
| arena | `variant` match / cup / duel, `allies` 0–3 (bots beside the people), `enemies` 1–4, `difficulty`, `cup` 1–3, `versus`, `players` | `arena.cup` |
| flood | `variant` levels / endless / free, `level` 1–8, `players` | `flood.l1`…, `flood.endless` (ms survived) |
| dragon | `variant` hunt / fly / magnus, `difficulty`, `players` | `dragon.hunt`, `dragon.fly`, `dragon.magnus` (ms); taming sets `save.data.flags.dragon = true` |

`stars` are kept per mode and `setup.level` (slope: put the track number into `level` as well). Times are milliseconds. Packs `heroes`, `skeletons`, `weapons` are always loaded before `init`.

## Sound (landed)

- Effect names are `SFX_NAMES` at the top of `src/core/audio.ts`; `tsc` rejects any other. Nearest match beats a new name.
- A mode calls `audio.music('tower' | 'race' | 'battle' | 'boss' | 'flood')` in `start()`. The app plays `victory` / `defeat` under the results screen, muffles everything on pause and wakes the sound on the first click: modes do none of that.
- `audio.intensity(0..1)` drives the layered `flood` track. `audio.loop(name, { at })` gives a handle; stop every loop in `dispose()`.
