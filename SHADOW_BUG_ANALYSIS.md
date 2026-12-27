# Shadow bug — full scan, measurements and verdict

> **UPDATE 2026-12-11 (later the same day): the shadow map is REMOVED.**
> The user asked for the whole shadow system to go, because the grey patch on the roof and on
> the top of the wall was still there after the bias fix. So `renderer.shadowMap.enabled` is
> now hard `false`, `sunLight.castShadow` is `false`, the shadow camera, the bias knobs, the
> freeze/thaw machinery, `?shadows`, `?shbias`, `?shnb`, `?shint`, `?shmap`, `enableWorldShadows`
> and `src/world/ShadowCoverage.ts` are all deleted. Nothing in the URL can turn it back on.
> The world is lit by the sun (through the surface normal), the HDRI environment and the
> hemisphere bounce light. The sections below are kept as the record of what was measured
> before that decision.

> **UPDATE 2 2026-12-11 (last): the ROOT CAUSE was n8ao, not the shadow map. The AO pass is now REMOVED.**
> After the shadow map was deleted the user still saw the dark band on the B12 roof and on the
> wall, and they were right. Reproduced at their exact camera (X -118, Z -20, elev 41.5, looking
> at the roof) and measured on a 16x9 luma grid of the frame:
>
> | frame | B12 roof, left half -> right half |
> |---|---|
> | as shipped (shadow map off, AO on) | 152-167 -> 202-206 |
> | albedo map off | 194-201 -> 224-225 |
> | normal map off | no change |
> | roughness map off | 163-171 -> 204-206 |
> | roof material forced to unlit MeshBasicMaterial red | 45-48 -> 54 (band still there) |
> | **`postFx.ao.configuration.aoRadius = 0.01`** | **206 206 208 206 207 206 (flat)** |
>
> The band is the ambient-occlusion pass. It is not geometry: the roof is one BoxGeometry with
> vertex normals exactly (0, 1, 0), one whitePlaster material, 24 vertices, nothing above it
> (a 21x21 raycast grid found only the roof lid and the sky). It is not the albedo: the
> plaster_fine scan measures 205-217 luma across all 1024x1024 px, and a 1x1 white texture in
> its place changes nothing. It is not the normal map: `normalScale = 0` changes 0 pixels.
> It is a screen-space occlusion term, so it survives with the sun off, with the environment
> off and with the hemisphere light off, and it dies the moment the AO radius goes to zero.
>
> Mechanism: n8ao derives a screen-space kernel from a world-space radius (`aoRadius = 1.6 m`).
> On a large flat surface seen at a grazing angle the radius covers many more pixels on the near
> side than on the far side, so the kernel keeps finding the surface's own neighbours and calls
> them occluders. Halving the radius halves the band (0.45 m still leaves 185 -> 205); there is
> no setting that keeps contact shading and drops it.
>
> So in `src/world/PostFX.ts` the `N8AOPostPass` is no longer constructed and no longer added to
> the composer (chain is now RenderPass, Bloom, Vignette, tone+SMAA+grade). `aoConfig()` returns
> null so the quality governor skips it, and the `ao()` console hook answers 0. `npm run check`
> passes. Verified in the running build at three cameras: the user's own roof view (roof luma
> now 195-207, i.e. the texture's own grain and nothing else), a street view of the same wall,
> and a flying overview.

Report from a full read of the clone at `main` (`b8d384b`) plus a running copy in
headless Chrome (real WebGL2, software rasteriser) on 2026-12-11.

---

## 1. What the repo is

Three.js r186 sandbox of the JCBUST (YMCA) Faridabad campus. Vite dev server,
TypeScript, no backend, no database.

```
index.html            HUD + loading overlay + hotbar markup
vite.config.ts        dev server; serves game-assets/ map-data/ reference-images/
src/main.ts           bootstrap: renderer, sun, sky, HDRI, build, player, presets, loop
src/config/           campus2026.ts (B01–B24 footprints), assets.ts (landmarks)
src/player/           PlayerSandboxController.ts  (walk, gravity, fly, teleport)
src/systems/          WeaponSystem, DestructionSystem, FPSArms, weaponData, SoundFX
src/world/            CampusBuilder, BuildingKit, MaterialLibrary, PbrTextures,
                      RoadNetwork, VegetationLibrary, StaticMerge, ShadowCoverage,
                      PostFX (N8AO+bloom+SMAA+ACES), AdaptiveQuality, SkyDome,
                      SurfaceDetail, CityContext, PropLibrary, ...
src/world/buildings/  per-building builders (ShriKrishnaBhawan = B12, etc.)
tools/                audit, check_b12, diag_stair
```

Boot order that matters for shadows (`src/main.ts`):

```
renderer + shadowMap.type            ~L120-150
sunLight + shadow camera + bias      ~L243-330
HDRI environment                      ~L370
CampusBuilder.build()                ~L400
PbrLibrary.loadAll() + retileScene    ~L420
mergeStaticWorld()  (static merge)    ~L447
enableWorldShadows() (cast/receive)   ~L472
PostFX + AdaptiveQuality              ~L520-570
animate() loop, shadow freeze logic   ~L1500-1600
```

Coordinate system: metres, Y up, X+ east, Z+ south.

---

## 2. How the sun and its shadow are wired

| Thing | Value | Where |
|---|---|---|
| Sun direction (afternoon) | position `(-150, 150, 120)` → 38° elevation, sun in the **south-west** | `main.ts` ~L136, ~L680 |
| Sun intensity / shadow strength | 2.9 / `shadow.intensity 0.55` | ~L690 |
| Shadow camera | ortho 380 × 380 m, `near 1`, `far 520`, `updateProjectionMatrix()` called once | ~L180-231 |
| Shadow map | 4096 (high) / 3072 / 2048 / 1536 by quality tier | `AdaptiveQuality.ts` |
| Depth bias | was **+0.0002** (now **-0.0012**) | ~L262-280 |
| Normal bias | 0.2 m | ~L282 |
| Shadow camera origin | `sunRig`, follows the player in 1 m steps | ~L300-330, loop ~L1520 |
| Shadow map refresh | frozen (`autoUpdate = false`), thawed on rig move / TOD change / tier change | ~L612-621, ~L1561-1591 |
| Default state | **cast shadows OFF** unless `?shadows=1` | ~L139-141 |

Shadows point **north-east** (away from a south-west sun).

---

## 3. What I measured (clay A/B, real render)

Method: load the page with `?shadows=1&hemi=0.55&shmap=2048`, replace every material
with one grey standard material (`scene.overrideMaterial`), render the same camera
twice — once with the shadow map, once with `shadowAb(false)` — and read the same
pixels. Nothing to guess at: every number is `sun term with map` vs `sun term without`.

Before the fix (bias `+0.0002`):

```
B12 roof, 18 points     lost  4 % .. 16 % of its brightness   (d = -4 .. -19 / 255)
sunlit apron beside it  lost  8 % .. 16 %
real cast shadow        lost 40 % .. 46 %  (correct, stays)
```

A vertical raycast over the whole roof found **nothing above it** except the roof lid
itself (y 22.75) and the sky sphere (y ≈ 3986). So no object in the scene casts that
darkness onto the roof.

Conclusion: the roof and the sunlit ground were **shadowing themselves** — classic
shadow acne — at partial strength, which reads on screen as a soft grey patch lying
on the roof and over the top of the wall, with no caster anywhere. That is the
"shadow projected on the building" report.

After the fix (bias `-0.0012`):

```
B12 roof, 18 points     0 .. 0     (all clean)
sunlit ground            0 .. 0
real cast shadow        -40 .. -54  (unchanged, and still starts at the wall foot)
```

At the worst quality tier (1536 shadow map) the worst residual is 4/255 ≈ 1.5 %.

---

## 4. Why the bias was wrong

`LightShadow.bias` is **added to the receiver's depth** in normalized shadow-camera
depth:

```glsl
shadowCoord.z += shadowBias;
... texture2DCompare(...): return step(compare, storedDepth);   // 1 = lit
```

`compare` larger than `storedDepth` ⇒ shadowed. So a **positive** bias makes the
receiver look *farther* from the sun than it really is, which is exactly the condition
that lets a flat surface shadow itself. Negative is the standard three.js fix
(`-0.0001` … `-0.001` in the docs), and its world size is
`bias × (far − near)` = `bias × 519` m along the light here.

The old comment in `main.ts` claimed the opposite ("a small positive bias can only push
a shadow slightly away from its caster"), and the previous sessions kept tuning
`normalBias` and the map size around that inverted assumption. That is why the roof
artefact survived a 4096 map, a 0.2 m normal bias and a pinned map.

---

## 5. Every cause I checked, and its status

| # | Possible cause | Status |
|---|---|---|
| 1 | **Positive depth bias → self-shadowing (acne) on flat, sunlit receivers** | **Confirmed and fixed** (see above) |
| 2 | Sun below the horizon, so shadows would fall upward | Ruled out. All three presets keep `sunLight.position.y` at +150 / +48 / +140, and the sky's `sunDir` matches the light. |
| 3 | Geometry above the roof casting it (a stray slab, an interior shell, a duplicated mass) | Ruled out for B12: vertical raycast over the whole roof hits only the roof lid and the sky. |
| 4 | Shadow camera too small / casters clipped (the `left/right/top/bottom` bug that was fixed in `b8d384b`'s ancestry) | Ruled out. 380 m box, `updateProjectionMatrix()` is called, light is 243 m from the target, `near 1 / far 520` keeps every caster in range. Ground 190 m out is shaded correctly. |
| 5 | Peter-panning (shade detached from the caster) | Not the reported symptom, and not present after the fix: the building's shade still starts at the wall foot. |
| 6 | Frozen shadow map (`autoUpdate = false`) leaving a stale map after the rig moves | Real risk in general, but the loop sets `needsUpdate` on every rig move, TOD change and tier change. Left as is. If you ever add something that moves the sun without calling `thawShadows()`, this becomes the bug. |
| 7 | Roof surface is a 0.1 m plaster lid 0.02 m above the parapet head, with a normal-mapped PBR plaster texture | **Secondary cause of "grey patch on the roof".** Two nearly coplanar surfaces plus a strong normal map on a sunlit plane will mottle. Knobs already in the code: `?nmul=` (normal map strength), `?flat=1` (strip relief), `?shadows=0`. |
| 8 | N8AO ambient occlusion (radius 1.6 m, intensity 1.35) | Not the cause of a roof-wide patch (its radius is 1.6 m). It does darken wall/parapet contacts, which is wanted. |
| 9 | Ground macro-variation shader | Not applicable to the building; it is applied to ground materials only, and it only lightens since commit `8d0ae28`. |
| 10 | AO / grade / bloom passes | Ruled out — the darkening appears and disappears with `shadowAb(false)` alone. |

---

## 6. How to see it yourself

Dev server, then:

```
?shadows=1                          cast shadows on
?shadows=0                          cast shadows off (this is the default build!)
?shbias=-0.0012&shnb=0.2            the new bias, explicitly
?shbias=0.0002                      the old value, to see the patch come back
?shmap=4096 / 1536                  pin the shadow map edge
?quality=high|balanced|fast         pin the quality tier
```

In the console:

```js
__ymcaWorld.shadowAudit()      // map size, bias, normalBias, caster count, frozen state
__ymcaWorld.mapReady()         // is a map allocated at all
__ymcaWorld.shadowMapStats()   // how much of the map has depth in it
__ymcaWorld.thawShadows()      // force a redraw after moving the sun
__ymcaWorld.setSun(-150,150,120)
__ymcaWorld.shadowAb(true)     // recompiled A/B frame as a PNG data URL
```

---

## 7. What is still open

* The repo does **not** contain `game-assets/`, `map-data/` or `reference-images/`
  (the 71 MB CC0 pack). Headless runs therefore render with no PBR maps and no HDRI,
  so I could not reproduce the exact look of the screenshot — only the geometry, the
  light and the shadow map. Material-side artefacts (item 7) can only be judged on a
  machine that has the asset pack.
* `pnpm`/`npm install --legacy-peer-deps` is required (`three-pinata` peer range).
* The weapon GLB is missing from the repo, so `bootstrap()` aborts at
  `weapons.loadSlot(1)` and `__ymcaWorld` never appears unless the request is stubbed
  or the asset is present. This is worth fixing on its own: one missing prop kills the
  whole page.
