# AGENTS.md — read this first

Handoff guide for any AI agent or developer who picks up this project with zero context.
It describes what the game is, where everything lives, how to run it, what the user
requires, and what is still open. `README.md` and `START_HERE.md` are older and partly
out of date (they say Part 2 does not exist; it does now). Where they disagree with this
file, trust this file.

---

## 1. What this is

A browser 3D sandbox of **J.C. Bose University of Science & Technology, YMCA** (Sector 6,
Faridabad) with the aim of a **near-real GTA-style** feel. You walk around the real
campus (B01–B23, gates, roads, lawns, trees, 1969 red-brick spine, B12 Shri Krishna
Bhawan) and a 300 m ring of the surrounding city. First-person-style third-person body
with a 9-slot weapon bar, shootable glass and lights, destructible walls, a frag grenade
with a full explosion effect, a real-time IST sky, and an FPS counter.

There are **no missions, no quests, no objectives**. It is a sandbox.

- Repo: https://github.com/hackerlemonaru/ymca-campus-game (remote `origin`, branch `main`)
- Old repo kept for history: `old-origin` → ymca-faridabad-3d-world
- Dev URL: http://localhost:5173 · Prod preview URL: http://localhost:4173
- The user is on Windows and runs the game on localhost.

---

## 2. Run it

```bash
npm install --legacy-peer-deps     # the flag is required (three-pinata peer dep)
npm run dev                        # dev server, port 5173, reads src/ live
npm run check                      # tsc --noEmit + API check
npm run build                      # tsc && vite build  → dist/
npm run prod                       # build, then vite preview on port 4173
npm run audit                      # geometry / road / planting validator
```

Two servers run at once (see `docs/two-servers.md`):
- **5173** = dev, live `src/`. Use this while changing code.
- **4173** = production build from `dist/`. It only changes when you run `npm run prod`.

On the user's machine the Vite dev server may already be running in the background
(log often written to `/tmp/dev.log`). Kill or reuse it before starting another on 5173.

### Dependencies (from package.json)
three 0.186, postprocessing, n8ao (AO), three-mesh-bvh (raycast against world),
@dgreenheck/three-pinata (wall shattering), vite 8, typescript 7, playwright-core (diag scripts).

---

## 3. Controls

| Input | Action |
| --- | --- |
| Click overlay | Lock pointer and play |
| W A S D / arrows | Jog (4.4 m/s) |
| Ctrl | Walk (1.6 m/s) |
| Shift | Sprint (7.4 m/s) |
| Space | Jump |
| Left mouse | Fire (hold for auto) |
| Right mouse | Aim down sights |
| R | Reload |
| 1–9 or wheel | Switch weapon slot (slot 9 = frag grenade, thrown) |
| F | Toggle spectator fly (WASD + Space/Q, Shift = fast) |
| T (or button) | Cycle time-of-day preset (afternoon → sunset → night); a manual choice turns off the automatic IST sky |
| M (or button) | Toggle third-person / first-person camera |
| `?fp=1` | Start in first-person debug view |

Speeds are set to match GTA V: walk 1.6, jog 4.4, sprint 7.4, aimed about 1.5 m/s.
Character clip timescales in `CharacterRig.ts` are tuned to those bands so feet do not slide.

---

## 4. Layout of `src/`

```
src/
  main.ts                 bootstrap: renderer, HDR env, lights, real-time IST sky, quality,
                          HUD, input glue, __ymcaWorld debug hook, render loop
  config/
    campus2026.ts         VERIFIED_BUILDINGS_2026 (B01–B23 rects), VERIFIED_GATES, WEST
    assets.ts             assetUrl() + CAMPUS_LANDMARKS (teleport bookmarks)
  player/
    PlayerSandboxController.ts  pointer-lock movement, gravity, step-up, fly mode, sprint
    CharacterRig.ts       third-person body (sam.glb): clip blend, aim overlay, both-hand grip, fire kick
  systems/
    weaponData.ts         WEAPONS table, slots 1–9 (data only; edit here to change a gun)
    WeaponSystem.ts       loads gun GLBs, scales from bbox, fires, recoil, tracers, smoke, shells, grenade
    FPSArms.ts            (first-person arm helper)
    DestructionSystem.ts  destructibles, bullet hits, wall shatter, BlastFx explosion
  world/
    CampusBuilder.ts      orchestrator that assembles the whole campus in order
    buildings/            ShriKrishnaBhawan.ts (B12), VishwakarmaBhawan.ts, MechanicalCivilBlock.ts,
                          MechCivilCourt.ts, Bakery.ts
    MaterialLibrary.ts    all PBR materials and colours
    PbrTextures.ts        PBR texture library + MATERIAL_TO_TEXTURE mapping (36 sets)
    RoadNetwork.ts        VERIFIED_ROADS_2026 + clearance-aware road builder
    campusPlanting.ts     planting table + auditPlanting()
    groundZones.ts        explicit surface rectangles (lawn, asphalt, paver, earth ...)
    VegetationLibrary.ts  6 tree species, instanced
    PropLibrary.ts / PropLod.ts   GLTF props + procedural furniture
    BuildingKit.ts        buildEnterableBuilding(): facades, stairs, walkable slabs
    StaticMerge.ts / SceneOptimizer.ts   merge static meshes by material (draw-call cut)
    SkyDome.ts            sky dome shader
    PostFX.ts             composer: SMAA, AO (N8AO), bloom, grade
    AdaptiveQuality.ts    frame governor: high / balanced / fast tiers, 30 fps target
    CityContext.ts        300 m surrounding city
    WalkableWorldPhysics.ts  flat slabs, ramps, wall AABBs, BVH raycast
    BlockRegistry.ts, SurfaceDetail.ts, rectMath.ts
  audio/SoundFX.ts        WebAudio one-shots: gunshots, glass, light pop, masonry, explosion
```

### Coordinate system
- Metres, Y up, **Z+ is south, X+ is east**.
- Main Avenue runs along **Z = −24**. Campus walls at X ≈ ±173, Z = −120 and Z = +114.5.
- Spawn: `[-184, 1.70, −24]` (outside Gate 1).
- Buildings are axis-aligned rects `[minX, minZ, maxX, maxZ]`.

### The data model — edit data, not geometry
- Footprints: `src/config/campus2026.ts`. Change the rect and the builder follows.
- **B12 Shri Krishna Bhawan was moved 5 m back (north) on the user's request.** It now
  spans `minZ -6 / maxZ 32`. The same shift is repeated in
  `campus2026.ts` B12 rect `[-150,-6,-130,32]`, `CampusBuilder.ts`
  `furnishCafeteria(-149,-131,-6,32,…)`, and `campusPlanting.ts` `clearOfB12` z `-15..41`.
  If you move B12 again, change all four together and re-run `npm run audit`.
- Roads: `RoadNetwork.ts` subtracts solid footprints from corridors, so a road never
  crosses a wall. Planting: `campusPlanting.ts`, validated by `auditPlanting()`.
- The canteen is the ground floor of B12, not a separate block.

### Build order in `CampusBuilder.build`
ground zones → roads → walls & gates → sports / Lal Chowk → north blocks → 1969 spine →
SW (B12 cafeteria, bank, CCSD) → central → east → 300 m city → vegetation → static merge.

---

## 5. Systems in detail

### Static merge (performance)
`SceneOptimizer` / `StaticMerge` merge static meshes by material at the end of build
(about 17k source meshes → ~700–850 batches / draw calls).
**Any animated or interactive object must set `userData.noMerge = true`.**
Destructibles (`userData.destructibleId`), InstancedMesh and multi-material meshes are skipped.

### Rendering
- Renderer: WebGL2, no canvas MSAA (the composer does its own AA through SMAA). There is
  a fallback that makes a bare WebGL2 context if the driver rejects three's attributes
  (seen on AMD RX 5500M under ANGLE/D3D11).
- Shadows: on by default; `?shadows=0` turns the sun shadow map off.
  Read `SHADOW_BUG_ANALYSIS.md` before touching shadow/normal code.
- PostFX: SMAA + N8AO + bloom + colour grade.
- Quality tiers: `high` / `balanced` / `fast`; `AdaptiveQuality` moves between them to hold
  the frame target (default 30 fps, `?fps=60` changes it). Force with `?quality=fast`.

### Real-time IST sky
`main.ts` → `istClock`, `applyRealtimeSky()`: sun altitude comes from the live IST clock
(latitude 28.41, longitude correction). Colours are mixed for dawn, day, sunset and night.
It refreshes every 60 s. Pressing T / the time button sets `manualTod = true`, which turns
the automatic sky off. HUD `#hud-tod` shows `IST HH:MM`.

### FPS meter
`#fps-meter` in `index.html`, bottom-left: value + tier. Fed by `quality.fps` / `quality.tier`
in `main.ts`. Hidden when `?capture` is set.

### HUD
`index.html` holds all HUD elements: `#hud-coords`, `#hud-elev`, `#hud-mode`, `#hud-tod`,
`#zone-name`, `#minimap-canvas`, `#weapon-bar`, `#wpn-ammo`, `#wpn-name`, `#wpn-status`,
`#mc-hotbar` (transparent hotbar), `#fps-meter`, `#teleport-panel`, `#click-to-play`,
`#loading-screen`, buttons `#btn-fly`, `#btn-tod`, `#btn-tp`, `#build-stamp`.

### Weapons (`weaponData.ts`, `WeaponSystem.ts`)
9 slots: 1 pistol_9mm (Poly Haven `service_pistol`), 2 revolver, 3 SMG, 4 shotgun,
5 AK rifle, 6 M4 rifle, 7 sniper, 8 bullpup, 9 frag grenade. Models under
`game-assets/weapons/realistic_guns/`; each is normalised to `lengthM` from its own bbox.
Poly Haven files carry duplicate `_a` / `_b` variants and loose parts; slot 1 hides `_b$`,
`bullet` and `magazine_empty` **before** measuring the box. Never delete that hiding step:
without it the gun renders twice or scales wrong.

Firing produces: muzzle flash light (`worldMuzzleLight`), muzzle smoke puffs (procedural
smoke texture), a 22 mm tracer starting 0.9 m out, impact dust + spark puff, ejected shells,
recoil, sound. Hitting a destructible calls `DestructionSystem.applyBulletHit()`.

### Character (`CharacterRig.ts`)
Body is `game-assets/characters/sam.glb`. Clips found inside: Idle_Standing, Walk_Relaxed,
Walk_Brisk, Jog, Run, Walk_Carry, Sit_Stand. Mapping: idle / walk / run.
Aim and fire are additive overlays on top of the clip, done in world space on the arm bones.
Finger curl axis is **measured at load** (`detectCurlAxis` / `measureCurl`) so both hands
grip. Gun placement is tuned with `GUN_OUT_FWD` / `GUN_OUT_DOWN`. The current gun pose was
only checked in still screenshots, not in live play.

### Explosions and destruction (`DestructionSystem.ts`)
Grenade calls `triggerExplosion()`. `BlastFx` = hot core billboard, 8 fire bodies,
14 smoke puffs, ground shockwave ring, a flash `PointLight` (140 → 0 over 0.24 s), a scorch
decal. `hasLiveDebris` covers blasts so the quality governor knows when work is alive.
`repairAll()` clears everything.

### Physics (`WalkableWorldPhysics.ts`)
Flat slabs, ramps, wall AABBs, step-up for stairs, BVH raycast for bullets. Stair fixes
were a large pain point — do not change stair geometry casually.

---

## 6. Assets — NOT in git

`game-assets/` is about 128 MB and is git-ignored. `map-data/` and `reference-images/` are
also ignored and are **not present** in this workspace. A fresh clone runs but shows missing
textures and models until assets are put back in:

- `game-assets/characters/sam.glb` — player body
- `game-assets/weapons/realistic_guns/*.glb` — guns
- `game-assets/textures_pbr/<set>/` — 36 CC0 PBR sets (Poly Haven)
- `game-assets/textures_hdri/` — sky HDRIs
- `game-assets/props/` — furniture, trees, vehicles props

How assets are served: `vite.config.ts` adds a middleware that streams `/game-assets`,
`/map-data` and `/reference-images` from the project folder first, then from the parent
folder, and copies them into `dist/` on build. There is no `public/` folder and you must not
create one. If you clone elsewhere, copy `game-assets/` into the project root.
`tools/assets_pull.sh` and `tools/hf_assets_pull.py` restore assets from the authoring
workspace cache or a Hugging Face mirror (needs `HF_TOKEN`; not set here).

Files starting with `LICENSE` inside asset folders are the CC0 licences — keep them.

---

## 7. Debugging and capture

`window.__ymcaWorld` exposes: `scene, camera, renderer, player, physics, props, weapons,
postFx, pbr, THREE, grade(bool), captureMode, quality(tier|'auto'), measure(n)`.
`await __ymcaWorld.measure(180)` returns `{ frames, avgMs, fps, p95Ms, drawCalls, tris }`.

URL switches (both ports): `?shadows=0`, `?quality=fast|balanced|high`, `?fps=60`,
`?fp=1`, `?capture=1&dpr=1` (HUD hidden, fixed DPR), `?perf` (perf overlay),
`?tod=night`, `?flat=1` (strip normal relief), `?nmul=<n>` (normal strength),
`?hemi=<n>`, `?stair=west`. `?capture` also exposes `captureMode` and `w.hold(true)`.

Screenshot harness used on this Windows machine (see `diag/r39.mjs` … `r41.mjs`):
- Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe` driven with
  playwright-core, launched with `--enable-unsafe-swiftshader --ignore-gpu-blocklist --use-angle=default`.
- Open `http://127.0.0.1:5173/?capture=1&dpr=1`, wait for world ready, call
  `__ymcaWorld.postFx.render(1/60)` (or let the loop run), take a PNG.
- Frames over ~768 KB cannot be attached to chat. Shrink with
  `ffmpeg -y -v error -i x.png -vf scale=640:-1 -q:v 5 /tmp/x.jpg`.
- Put temp output in the system temp folder; `shots/` is a local capture dump and is
  git-ignored. Only small preview images live in `preview/`.

Windows / Git Bash notes:
- Run bash syntax, not cmd. Forward slashes in paths. Native switches starting with `/`
  need `MSYS2_ARG_CONV_EXCL='*'`.
- A push to GitHub can take 2–4 minutes on this connection; run it in the background and
  poll the log instead of using a short timeout.
- Never put the GitHub token in a file or in `.git/config`. Use it inline for one push
  command only.

GitHub Actions: `.github/workflows/render.yml` renders stills on a runner for visual checks
(manual dispatch only; no push trigger).

---

## 8. Rules the user set — do not break them

1. **Never invent content.** No signage, shops, boards or props that are not in the
   reference material. Several were added and then deleted on request.
2. **Measure colours, do not guess.** Values live in `MaterialLibrary.ts`; measured swatches
   are in `docs/colour_measurements_v2.json` and `docs/B12_MEASURED_COLOURS.json`.
3. **Ground is zoned, not one lawn.** Use explicit surface rects in `groundZones.ts`.
4. **Trees must not all look the same.** Six species.
5. **Roads need context** (kerbs, footpaths, drains, planters, markings) and must connect.
6. **Canteen is the ground floor of B12**, not a separate block.
7. **GTA V movement feel**: walk 1.6, jog 4.4, sprint 7.4 m/s. Do not "fix" the walk
   back to a slower zombie stride.
8. **Real-time IST weather/sky**, not a fixed preset.
9. **FPS counter stays bottom-left.**
10. **Transparent hotbar** (Minecraft style), real grenade blast, spectator fly (F).
11. **30 fps target** by default; the governor may downgrade tiers to hold it.
12. **Ports 5173 (dev) and 4173 (prod)** stay as they are.
13. Older README/START_HERE said "do not start Part 2 until told" — that was lifted by the
    user; weapons, hotbar, destruction and the third-person character are all in scope now.
    Scope is still whatever the user asks for in the current turn; do not add extras.

---

## 9. Known open items and limitations

- **Red box (img-2) not found yet.** The user showed a low red/maroon box with a pale
  mottled top on the grass and asked to delete it. The world is merged into ~841 static
  batches, so object dumps return batch bounds, not one prop. Nearest dumps: a
  `graniteStepStone` batch near x −152, z 18, and an 8.5 m red disc `#ef4444` at
  (−9.9, 76.9). Neither matches. Ask the user for the HUD X/Z while standing at it.
- **Gun-in-hand read** is acceptable but the grip sits near the fingertips and the support
  hand is slightly behind the grip. Nudge `GUN_OUT_FWD/DOWN` and the support IK target if
  asked. Only checked in stills.
- **Not yet seen in live play**: walking/sprint clips, explosion, tracers, sky change.
  Verified only by code read and still captures. Do not claim they "work" unless observed.
- **Real FPS on the user's hardware is unmeasured.** Ask for the `?perf` number before
  tuning `AdaptiveQuality`.
- Upper floors above 2F are visual only (walkable slabs on GF and 1F).
- Geometry is mostly authored procedurally in TypeScript. Blender (`bpy`) was not installed
  on the user's machine during this work; moving buildings to Blender-authored GLB meshes
  is the main remaining quality upgrade.
- `dist/` is git-ignored and rebuilt by `npm run build`.
- `shots/` is a 120 MB local dump of capture frames, not in git.

## 10. Recovering history

If you need the exact earlier decisions, the GitHub commit log and
`docs/RESEARCH-photoreal-and-video-to-3d.md`, `SHADOW_BUG_ANALYSIS.md` and the comments in
the changed files (`CharacterRig.ts`, `WeaponSystem.ts`, `DestructionSystem.ts`,
`PlayerSandboxController.ts`, `main.ts`) record why each choice was made. Read the comments
before changing tuned constants — most of them were set from a screenshot correction.
