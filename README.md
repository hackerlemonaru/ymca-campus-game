<div align="center">

# YMCA Faridabad — 3D Open-World Sandbox

**A browser-based, near-GTA-style reconstruction of J.C. Bose University of Science & Technology, YMCA (Sector 6, Faridabad) — the real 20-acre walled campus plus a 300 m ring of city around it.**

[![Three.js](https://img.shields.io/badge/Three.js-r186-000000?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![WebGL 2](https://img.shields.io/badge/WebGL-2-990000?logo=webgl&logoColor=white)](#)
[![Assets CC0](https://img.shields.io/badge/assets-Poly%20Haven%20CC0-4CAF50)](https://polyhaven.com/)
[![Platform](https://img.shields.io/badge/platform-desktop%20browser-0078D7?logo=googlechrome&logoColor=white)](#)

[Play locally](#-quick-start) · [Features](#-features) · [Screenshots](#-screenshots) · [Controls](#-controls) · [Architecture](#-architecture) · [Agent guide](AGENTS.md)

</div>

![YMCA campus aerial view](docs/screenshots/campus-aerial-south.jpg)

---

## About

This project rebuilds the YMCA Faridabad campus as a walk-around 3D sandbox in the browser.
Every building footprint, road, gate, lawn and tree position comes from measured reference
material: campus map data, an official campus map board, photo packs and the user's own
walkthrough video.

It is a **sandbox**. There are no missions, no quests and no objectives. You spawn outside
Gate 1, walk into the campus, and do what you want — explore the 1969 red-brick spine, climb
the stairs of Shri Krishna Bhawan, or test the weapon bar on shatterable glass and walls.

> **For AI agents:** read [`AGENTS.md`](AGENTS.md) before touching anything. It is the full
> zero-context handoff: system internals, tuned constants, debug hooks and open items.

---

## ✨ Features

### World
- **Verified campus layout** — buildings B01–B23, gates, perimeter walls and the 1969 academic spine, all placed from measured rectangles.
- **Real roads with context** — asphalt and paver surfaces, kerbs, footpaths, drains, planters, zebra crossings, speed breakers. Roads are cut around building footprints, so a road never runs through a wall.
- **Zoned ground** — explicit lawn, earth, paver and asphalt rectangles instead of one blanket green plane.
- **Six tree species** with distinct silhouettes, instanced for speed and placed by an auditable planting table.
- **Enterable buildings** — walkable slabs, stairs, doors, furniture. The canteen is the ground floor of Shri Krishna Bhawan (B12), as in real life.
- **300 m city context** around the campus walls so the horizon is never empty.

### Look and atmosphere
- **PBR materials** — 36 CC0 texture sets (albedo, normal, roughness/ARM) mapped to every surface and retiled to real-world scale.
- **Real-time IST sky** — sun position, sky colour and light colour follow the live Indian Standard Time clock, refreshed every minute. Dawn, midday, golden hour and night all blend smoothly.
- **Post-processing** — SMAA, N8AO ambient occlusion, bloom and colour grade.
- **Adaptive quality** — the frame governor trades resolution/scaling between `high`, `balanced` and `fast` tiers to hold the target frame rate (30 fps by default).

### Player and movement
- **Third-person character** with a rigged body (`sam.glb`) and blended clips: idle, walk, jog and sprint.
- **GTA V speeds** — walk 1.6 m/s (Ctrl), jog 4.4 m/s, sprint 7.4 m/s (Shift), aimed ≈ 1.5 m/s. Clip tempos track the real speed, so the feet do not slide.
- **Aim-down-sights**, fire kick, recoil, reload and weapon-switch motion as additive overlays on the arm bones.
- **Both hands grip the weapon** — the finger curl axis is measured at load so each hand closes correctly.
- **Spectator fly mode** (F), first/third person camera (M), jump, gravity, stair step-up.

### Combat and destruction
- **9-slot weapon bar** with real GLB models, each normalised to its real-world length.
- **Visible fire effects** — muzzle flash light, muzzle smoke puffs, a tracer streak, impact dust and sparks, ejected shells, recoil and synthesised gunshot audio.
- **Frag grenade** (slot 9) — lobbed and timed. The blast has a hot core, fire bodies, drifting smoke, a ground shockwave ring, a flash light and a scorch mark.
- **Shootable world** — glass shatters, lights pop, walls break into Voronoi shards. Sound effects are synthesised with WebAudio.

### UI
- **HUD** with live coordinates, elevation, mode, IST time, zone name, live minimap, weapons bar and a transparent hotbar.
- **FPS counter** in the bottom-left corner with the current quality tier.
- **Teleport bookmarks** (14 landmarks) and time-of-day control.

---

## 📸 Screenshots

All screenshots come from the project's own capture mode (`?capture=1`), rendered by the
running build.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/campus-aerial-west.jpg" alt="Campus aerial view from the west"/><br/><sub><b>Campus aerial</b> — 1969 spine, track and surrounding city</sub></td>
    <td width="50%"><img src="docs/screenshots/b12-shri-krishna-bhawan-aerial.jpg" alt="Shri Krishna Bhawan aerial"/><br/><sub><b>Shri Krishna Bhawan (B12)</b> — moved 5 m back from the road to match life</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/b12-shri-krishna-bhawan-front.jpg" alt="Shri Krishna Bhawan front"/><br/><sub><b>B12 front</b> — six storeys, main entrance and ramps</sub></td>
    <td width="50%"><img src="docs/screenshots/main-avenue-hud.jpg" alt="Main Avenue with HUD"/><br/><sub><b>Main Avenue</b> — HUD, minimap, hotbar and weapon bar</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/pistol-aim.jpg" alt="Pistol aim three-quarter view"/><br/><sub><b>Pistol — aim</b> — both-hand grip, three-quarter view</sub></td>
    <td width="50%"><img src="docs/screenshots/pistol-fire.jpg" alt="Pistol firing"/><br/><sub><b>Pistol — fire</b> — muzzle flash, light and recoil kick</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/rifle-aim.jpg" alt="Rifle aim pose"/><br/><sub><b>Rifle — aim</b> — long gun mounted in the shoulder, support hand on the foregrip</sub></td>
  </tr>
</table>

---

## 🚀 Quick start

**Requirements:** Node.js 20+ and a desktop browser with WebGL 2.

```bash
# 1. Install dependencies — the flag is required
npm install --legacy-peer-deps

# 2. Make sure the asset folder is present (see Assets below)
#    game-assets/ lives in the project root and is not stored in git

# 3. Start the dev server
npm run dev          # → http://localhost:5173

# 4. Optional: validate the code and data
npm run check        # type-check (tsc --noEmit)
npm run audit        # building / road / planting validator
```

### Two servers

| Port | Server | What it shows | Command |
| --- | --- | --- | --- |
| **5173** | Vite dev server | Live `src/` — updates as you save | `npm run dev` |
| **4173** | Production preview | A compiled build from `dist/` | `npm run prod` |

`npm run prod` runs `tsc` first. If the code does not compile, the old `dist/` stays in place
and port 4173 keeps serving the last good build. See [`docs/two-servers.md`](docs/two-servers.md).

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 5173 |
| `npm run build` | Type-check and build into `dist/` |
| `npm run preview` | Serve the existing `dist/` on port 4173 |
| `npm run prod` | Build, then serve `dist/` on port 4173 |
| `npm run check` | `tsc --noEmit` plus the N8AO API check |
| `npm run audit` | Geometry validation: trees in buildings, roads through walls, overlaps |
| `npm run check:b12` | Validate the B12 (Shri Krishna Bhawan) placement |

### Assets

The art assets are **not stored in git** (about 128 MB):

| Folder | Contents |
| --- | --- |
| `game-assets/characters/` | Rigged player body (`sam.glb`) |
| `game-assets/weapons/realistic_guns/` | Nine weapon models |
| `game-assets/textures_pbr/` | 36 CC0 PBR texture sets |
| `game-assets/textures_hdri/` | Sky HDRIs |
| `game-assets/props/` | Furniture, trees, vehicles and other props |

`vite.config.ts` serves these folders through a small middleware — there is no `public/`
directory. Drop `game-assets/` into the project root and the dev and preview servers pick it
up. `tools/assets_pull.sh` can restore the folder from the authoring cache or a mirror.

All models and textures come from **Poly Haven** and are **CC0 (public domain)**. The licence
files are kept next to the assets.

---

## 🎮 Controls

| Input | Action |
| :--- | :--- |
| **Click** the start overlay | Lock the pointer and play |
| **W A S D** / arrow keys | Move |
| **Ctrl** | Walk (1.6 m/s) |
| **Shift** | Sprint (7.4 m/s) |
| **Space** | Jump |
| **Left mouse** | Fire (hold for automatic fire) |
| **Right mouse** | Aim down sights |
| **R** | Reload |
| **1 – 9** / mouse wheel | Switch weapon (slot 9 is the frag grenade) |
| **F** | Toggle spectator fly mode |
| **T** | Cycle time of day (afternoon → sunset → night) |
| **M** | Switch between third-person and first-person camera |

While flying: **WASD** moves, **Space** rises, **Q** or **Ctrl** descends, **Shift** moves fast.

---

## 🔫 Weapons

| Slot | Weapon | Class | Fire mode |
| :---: | :--- | :--- | :--- |
| 1 | 9mm Pistol | pistol | semi |
| 2 | .44 Revolver | revolver | semi |
| 3 | MP5 SMG | SMG | auto |
| 4 | Pump Shotgun | shotgun | pump |
| 5 | AK-47 Rifle | rifle | auto |
| 6 | M4A1 Carbine | rifle | auto |
| 7 | Bolt-Action Sniper | sniper | bolt |
| 8 | AUG Bullpup | bullpup | auto |
| 9 | M67 Frag Grenade | throwable | thrown |

Every weapon is pure data in [`src/systems/weaponData.ts`](src/systems/weaponData.ts):
model, real-world length, fire rate, magazine size, damage, spread, pellets, recoil, reload
time, sound profile and hand pose. To add or tune a weapon, edit that table — no other code.

---

## 🏗️ Architecture

```mermaid
flowchart TD
    A[index.html<br/>HUD + overlays] --> M[src/main.ts<br/>bootstrap and render loop]
    M --> P[PlayerSandboxController<br/>movement, physics, fly]
    M --> R[CharacterRig<br/>body, clips, aim overlays]
    M --> W[WeaponSystem<br/>fire, tracers, recoil, grenade]
    M --> D[DestructionSystem<br/>glass, lights, walls, blasts]
    M --> F[PostFX + AdaptiveQuality<br/>SMAA, AO, bloom, grade, tiers]
    M --> S[main.ts → applyRealtimeSky<br/>IST sky, sun, light colour]
    M --> C[CampusBuilder<br/>assembles the world]
    C --> B[config/campus2026<br/>footprints, gates]
    C --> RD[RoadNetwork<br/>corridors, kerbs, markings]
    C --> GZ[groundZones<br/>surface rectangles]
    C --> BG[buildings/*<br/>B12 and other blocks]
    C --> V[VegetationLibrary + campusPlanting<br/>6 species, planting audit]
    C --> CT[CityContext<br/>300 m city ring]
    C --> SM[StaticMerge / SceneOptimizer<br/>merge static meshes by material]
    B --> PH[WalkableWorldPhysics<br/>slabs, ramps, walls, BVH]
```

### Source map

```
src/
├── main.ts                     bootstrap: renderer, HDR environment, lights, IST sky,
│                               HUD, input glue, __ymcaWorld debug hook, render loop
├── config/
│   ├── campus2026.ts           VERIFIED_BUILDINGS_2026 (B01–B23), gates, campus origin
│   └── assets.ts               assetUrl() + 14 landmark teleport bookmarks
├── player/
│   ├── PlayerSandboxController.ts   pointer-lock movement, gravity, step-up, fly
│   └── CharacterRig.ts         character clips, aim/fire overlays, both-hand grip
├── systems/
│   ├── weaponData.ts           data table for all 9 slots
│   ├── WeaponSystem.ts         load, scale, fire, recoil, tracers, smoke, shells, grenade
│   ├── FPSArms.ts              first-person arm helper
│   └── DestructionSystem.ts    destructibles, bullet hits, wall shatter, BlastFx
├── world/
│   ├── CampusBuilder.ts        build orchestrator
│   ├── buildings/              ShriKrishnaBhawan, VishwakarmaBhawan, MechanicalCivilBlock,
│   │                           MechCivilCourt, Bakery
│   ├── MaterialLibrary.ts      PBR materials and measured colours
│   ├── PbrTextures.ts          texture library and surface mapping
│   ├── RoadNetwork.ts          road data and clearance-aware builder
│   ├── campusPlanting.ts       planting table and audit
│   ├── groundZones.ts          ground surface rectangles
│   ├── VegetationLibrary.ts    6 tree species, instanced planting
│   ├── PropLibrary.ts / PropLod.ts   GLTF props and detail levels
│   ├── BuildingKit.ts          enterable buildings: facades, stairs, walkable slabs
│   ├── StaticMerge.ts / SceneOptimizer.ts   draw-call reduction
│   ├── SkyDome.ts              sky dome shader
│   ├── PostFX.ts               SMAA, N8AO, bloom, colour grade
│   ├── AdaptiveQuality.ts      frame governor and quality tiers
│   ├── CityContext.ts          300 m surrounding city
│   ├── WalkableWorldPhysics.ts slabs, ramps, wall boxes, raycasting
│   └── SurfaceDetail.ts, BlockRegistry.ts, rectMath.ts
└── audio/SoundFX.ts            synthesised gunshots, glass, masonry, explosion
```

### Technology stack

| Layer | Choice |
| --- | --- |
| Renderer | [Three.js](https://threejs.org/) r186, WebGL 2 |
| Language / build | TypeScript 7, Vite 8 |
| Post-processing | `postprocessing`, `n8ao` |
| Raycasting | `three-mesh-bvh` |
| Fracture | `@dgreenheck/three-pinata` |
| Screenshot capture | `playwright-core` |
| Art | Poly Haven CC0 textures, HDRIs and models |

### Coordinate system and data model

- Metres, **Y up**, **Z+ south**, **X+ east**.
- Main Avenue runs along **Z = −24**. Campus walls sit at **X ≈ ±173**, **Z = −120** and **Z = +114.5**.
- Player spawn: `[-184, 1.70, −24]`, just outside Gate 1.
- A building is an axis-aligned rectangle `[minX, minZ, maxX, maxZ]` in `src/config/campus2026.ts`.

**Edit data, not geometry.** Change the footprint in `campus2026.ts` and the builder follows.
Roads are cut around footprints in `RoadNetwork.ts`; trees are placed and checked by
`campusPlanting.ts`. After any footprint change, run `npm run audit`.

**B12 Shri Krishna Bhawan was moved 5 m back (north)** on request, to match its real
position 5 m from the road. The shift lives in four places that must change together:

| File | Value |
| --- | --- |
| `src/config/campus2026.ts` | B12 rect `[-150, -6, -130, 32]` |
| `src/world/buildings/ShriKrishnaBhawan.ts` | `minZ -6`, `maxZ 32` |
| `src/world/CampusBuilder.ts` | `furnishCafeteria(-149, -131, -6, 32, …)` |
| `src/world/campusPlanting.ts` | `clearOfB12` z `-15 … 41` |

### Build order (`CampusBuilder.build`)

```
ground zones → roads → walls and gates → sports and Lal Chowk → north blocks
→ 1969 spine → SW block (B12 canteen, bank, CCSD) → central block → east block
→ 300 m city → vegetation → static merge
```

### Real-time sky

`applyRealtimeSky()` in `main.ts` computes the sun altitude from the live IST clock
(latitude 28.41° N, longitude correction for Faridabad). Sky dome, sun light, hemisphere
light and fog colours blend through dawn, day, sunset and night, and refresh once a minute.
Pressing **T** pins a manual time of day and turns the automatic cycle off until you switch
it back.

### Performance

`SceneOptimizer` merges every static mesh by material at the end of the build, baking world
transforms. That cuts roughly 17,000 source meshes to ~800 draw calls. Anything animated or
interactive must set `userData.noMerge = true` so it stays separate.

`AdaptiveQuality` watches frame time and moves between quality tiers to hold the target
frame rate. The target is 30 fps by default and can be changed with `?fps=60`.

### Debug switches

Both servers accept the same URL switches, so experiments need no code change:

| Switch | Effect |
| --- | --- |
| `?shadows=0` | Turn off the sun shadow map |
| `?quality=fast` / `balanced` / `high` | Pin a quality tier |
| `?fps=60` | Change the frame target from 30 to 60 |
| `?fp=1` | Start in first-person debug camera |
| `?capture=1&dpr=1` | Screenshot mode: HUD hidden, fixed pixel ratio |
| `?perf` | Draw-call and frame-time overlay |
| `?tod=night` | Start at night |
| `?flat=1` | Strip normal-map relief |
| `?nmul=<n>` | Scale normal-map strength |
| `?stair=west` | Inspect the west stair geometry |

In the browser console, `__ymcaWorld` exposes `scene`, `camera`, `renderer`, `player`,
`physics`, `weapons`, `postFx`, `quality(tier)`, `captureMode` and
`await __ymcaWorld.measure(180)` for a frame-time sample.

---

## 🎨 Design rules

These rules came from direct user corrections. They are not optional.

1. **Never invent content.** No signs, shops, boards or props that are not in the reference material.
2. **Measure colours, do not guess.** Sample the reference images and use the measured value.
3. **Ground is zoned.** Use explicit surface rectangles in `groundZones.ts`.
4. **Trees must not all look the same.** Six species with distinct shapes.
5. **Roads need context.** Kerbs, footpaths, drains, planters and markings — and every road must connect.
6. **The canteen is the ground floor of B12**, not a separate building.
7. **Movement matches GTA V.** Walk 1.6, jog 4.4, sprint 7.4 m/s.
8. **Sky is real-time IST**, not a fixed preset.
9. **FPS counter stays bottom-left.**
10. **30 fps target**, 5173 for dev and 4173 for production.

### Measured colours

| Surface | Measured from reference | Code value |
| --- | --- | --- |
| 1969 red brick | `rgb(168, 80, 64)` | `0xb05a48` |
| Compacted earth | `rgb(135, 106, 83)` | `0xa88a6e` |
| Terracotta paver | `rgb(136, 103, 92)` | `makeTiledPaver()` |
| Lawn / verge | `rgb(69, 85, 46)` | `0x5f7040` |
| Road asphalt | `rgb(142, 139, 138)` | `makeAsphaltMaterial()` |
| Cream cladding | `rgb(193, 189, 177)` | `0xd8d2c4` |

Full swatches: [`docs/colour_measurements_v2.json`](docs/colour_measurements_v2.json) and
[`docs/B12_MEASURED_COLOURS.json`](docs/B12_MEASURED_COLOURS.json).

---

## 📁 Repository structure

```
.
├── AGENTS.md                  zero-context guide for AI agents and new developers
├── README.md                  this file
├── START_HERE.md              short legacy handoff note
├── index.html                 page, HUD and overlay markup
├── vite.config.ts             dev/preview servers and the asset middleware
├── package.json               scripts and dependencies
├── src/                       game source (see source map above)
├── game-assets/               CC0 models, textures, HDRIs (not in git, ~128 MB)
├── docs/                      screenshots, research notes, colour measurements, campus plan
├── diag/                      capture and inspection scripts (r26 … r41 and helpers)
├── diag-*.mjs                 standalone diagnostic probes
├── tools/                     audit, asset pull, render and helper scripts
├── preview/                   small before/after preview images
├── media/                     render notes and manifest
└── .github/workflows/         manual render workflow for visual checks
```

---

## ✅ Current status and roadmap

**Working in the current build**

- Verified campus with 23 buildings, roads, planting, interiors and walkable stairs.
- Real-time IST sky, PBR materials and post-processing.
- Third-person character with GTA V movement speeds and a two-hand weapon grip.
- 9-slot weapon system with visible firing effects, audio, destructible glass, lights and walls.
- Frag grenade with a full blast effect.
- Minimap, teleport bookmarks, FPS meter, adaptive quality and debug switches.
- 5173 dev server and 4173 production preview.

**In progress / known limits**

- **Red box on the lawn** — the user asked to remove a low red box shown in a photo. It is
  still not located: the static merge makes single props hard to find. Waiting for its
  in-game coordinates.
- **Gun grip** — the pistol sits near the fingertips; the support hand is slightly behind
  the grip. Tuning lives in `CharacterRig.ts` (`GUN_OUT_FWD`, `GUN_OUT_DOWN`).
- **Live verification** — the walk/sprint clips, explosion, tracers and sky cycle have only
  been checked in still captures and code, not yet in live play.
- **Frame rate on real hardware** — not yet measured; the adaptive governor's tiers may
  need tuning once real numbers are in.
- Upper floors above the second floor are visual only.
- Geometry is mostly procedural TypeScript; moving buildings to authored GLB meshes is the
  next quality step.

---

## 🖼️ Reference material and credits

- **Campus ground truth:** walkthrough video, official campus map board, photo pack, OSM and
  satellite extracts, and 33 walkthrough stills supplied by the user.
- **Art and models:** [Poly Haven](https://polyhaven.com/) — CC0.
- **Character body:** `sam.glb`, CC0.
- **Weapon models:** Poly Haven / Kenney kit, CC0. Licence files are inside `game-assets/`.

Licence files are kept beside the assets. Check them before redistributing any new asset.

---

<div align="center">

**Made for the YMCA Faridabad campus.** · [Report an issue](https://github.com/hackerlemonaru/ymca-campus-game/issues) · [Agent guide](AGENTS.md)

</div>
