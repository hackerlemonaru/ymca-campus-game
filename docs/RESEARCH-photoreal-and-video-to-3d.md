# Two research notes

1. What actually moves a three.js scene toward photo-real, in order of payoff per frame.
2. The capture-to-model pipeline for the next buildings, from your 4K 30 fps 360 footage.

Both notes cite the sources checked. Nothing here is implemented unless the file says so.

---

## 1. Pushing the graphics toward photo-real

### The order that matters

Most "photoreal" advice is about shaders. In practice the perceived jump comes in this
order, and each step is cheap relative to the next:

| # | What | Why it is the biggest win | Cost |
|---|------|---------------------------|------|
| 1 | **Lighting model, one sun + HDR environment** | A PBR material with no environment map has nothing to reflect, so metal and skin read as flat paint. `scene.environment` from a real HDR sky fixes every surface at once. | 1 texture, no per-frame cost |
| 2 | **Shadow quality and contact** | A hard-edged, low-res shadow is the single clearest "this is a game" tell. Fit the shadow camera tightly, raise resolution, add a contact shadow under the character. | 1 extra pass |
| 3 | **Texture resolution where the camera looks** | Ground, facades, hands, gun. 2K on the hero object beats 4K on the background. | memory |
| 4 | **Specular response (roughness/AO maps)** | Uniform roughness over a whole wall reads as plastic. Concrete, glass and metal each need their own roughness. | free, it is in the map |
| 5 | **Screen-space reflections** | Wet paving, glass, car paint. three.js `SSRNode` (WebGPU) importance-samples the GGX lobe and reprojects over time: 2–3 ms, 98/82/46 % hit rates in the official examples. | 2–3 ms |
| 6 | **Anti-aliasing that keeps thin geometry** | Railings and stair nosings under 2 px flicker without it. TAAU renders at or below output size and still resolves them. | ~1 ms |
| 7 | **Tone mapping + bloom, once** | ACES filmic, applied after the composer, is already in this project. Applying it twice washes the image out. | free |
| 8 | **Level of detail + culling** | Not a look, a budget. Frees the milliseconds that steps 5–6 spend. | build time |

### What three.js gives you, concretely

- `MeshStandardMaterial` for everything, `MeshPhysicalMaterial` only for clearcoat, glass,
  sheen. `MeshBasicMaterial` for unlit UI only.
- Colour maps get `colorSpace = SRGBColorSpace`; normal, roughness, metalness and AO stay
  linear. Getting this wrong is the most common cause of "washed out" or "too dark" imports.
- glTF `ORM` packing: occlusion in red, roughness in green, metalness in blue. Poly Haven's
  `arm` map is exactly this, which is why the new guns pick up AO and wear for free.
- Environment: `RGBELoader`/`HDRLoader` + `EquirectangularReflectionMapping` +
  `scene.environment`. Both renderers prefilter it; no separate PMREM step is needed on the
  current three.js.
- Shadows must be enabled in three places: renderer, light, and per mesh
  (`castShadow` / `receiveShadow`).
- `SSRNode`, TAAU and FXAA live in the WebGPU/TSL path (`three/addons/tsl/display/...`).
  This project renders on WebGL2, so SSR here means the classic screen-space pass or a
  reflection probe, not `SSRNode`.
- Fill-rate is the frame-rate lever: pixel ratio, shadow map size, bloom resolution and
  the number of post passes. Geometry is rarely the limit in this scene (1.2 M triangles
  merge into 843 draw calls).

### Photo-real humans, specifically

Skin is the hardest material in real-time graphics because it is layered: an oily specular
layer over diffuse scattering. The practical steps that are available without a custom
shader:

1. A real skin diffuse map (not a flat colour). The face is the whole read at 3 m.
2. Roughness around 0.55–0.65 with a map, never a constant.
3. Low specular, high Fresnel at grazing angles.
4. Eyes need their own specular highlight; a painted eye always looks dead.
5. Subsurface approximation: a warm `emissive` at very low intensity on the skin material,
   or three.js `MeshPhysicalMaterial` with `sheen` at low weight, fakes the red bleed at
   ears, nose and fingers.

What we shipped: `sam.glb` (CC0, Innerscene/MakeHuman) — a modelled head with separate
eyebrows, eyelashes and teeth and a 4.6 MB skin diffuse. That is a real face, though still
a stylised one; a scanned head (`renderpeople.com/free-3d-people`) looks closer to a photo
and would be the next step if the face is still not good enough.

### Free sources checked

- Poly Haven (CC0, 4K PBR, direct download): `service_pistol`, `bolt_action_rifle_7_62`.
  Used for the two upgraded guns.
- Innerscene 3D Parts (CC0, MakeHuman bodies, 7 locomotion clips): `sam`, `harper`, `maya`,
  `jordan`. Used for the body.
- Renderpeople free samples: photogrammetry-scanned rigged people. Closest to photo-real;
  download is a form, format is FBX/Max/Maya — needs a conversion step.
- Grab3D (CC0, 499k-triangle 4K characters): far too heavy for a game frame budget.
- Meshopt/Draco compression is worth adding for the 20 MB body: it cuts GLB size by roughly
  half to two thirds and is decoded in a worker.

### Frame rate

Nothing here claims a measured frame rate. The headless renderer in this workspace is
SwiftShader (CPU), so its 25 fps says nothing about the user's GPU. Read the real number
with `?perf` in the top-right corner, then tune the `AdaptiveQuality` tiers from that.

---

## 2. Video → 3D pipeline for the next buildings

The footage is 4K 30 fps, 360°, one walk-around per building. That is exactly the input
every current reconstruction tool wants.

### Choose the output first

| Output | Best for | Tool | Editable mesh? |
|--------|----------|------|----------------|
| **Textured mesh** (OBJ/GLB) | Game geometry, collision, physics, LOD | Agisoft Metashape, RealityScan/RealityCapture | Yes |
| **Gaussian splat** (`.ply`/`.splat`) | Looking at the real thing, no collision | Postshot, LichtFeld Studio, Brush, 360 Gaussian Pro | No (points) |
| **Both** | Mesh for play, splat for the backdrop | Metashape alignment → both trainers | Yes |

For a playable campus, the mesh is the one that matters: the player has to stand on the
stairs. The splat is a great reference and a great skybox, but there is no collision in it.

### The pipeline, step by step

1. **Export the raw 360 file.** From Insta360 Studio / DJI app: equirectangular MP4, H.265,
   highest bitrate. Keep the original `.insv`/`.osv` too — re-stitching later is possible,
   re-shooting is not.
2. **Extract frames.** `ffmpeg -vf fps=2` is the starting point for a slow walk. One frame
   per 0.5 s at 4K is plenty; 30 fps of near-identical frames adds alignment cost and no
   detail. Delete blurred and near-duplicate frames.
3. **Split the equirectangular frames into flat views** — 6 to 8 per frame at 1920×1080.
   Perspective cameras are what COLMAP and Metashape align well. (Sparse spherical SfM in
   COLMAP 4.1+ can take equirectangular directly, but the 6-view export is the safe route.)
4. **Align (SfM).** Metashape: `Align Photos` high, sequential preselection, then
   `Gradual Selection` on reprojection error and reconstruction uncertainty, then
   `Optimize Cameras`. This is the step that fails when the footage pans too fast — a slow
   walk with overlap is worth more than resolution.
5. **Scale it.** Photogrammetry has no scale. Put one known distance in the scene (a door
   0.9 m, a riser 0.175 m, a floor-to-floor 3.5 m) and set the scale from it. Do this now,
   not later, or the building arrives 30 % wrong and every prop has to be re-fitted.
6. **Build the mesh.** Metashape depth maps → mesh, arbitrary surface, interpolation on.
   Then decimate to a game budget and bake a normal map from the dense mesh.
7. **Texture** at 8K mosaic, then split into material groups (concrete, plaster, metal,
   glass) so the game can use roughness per group.
8. **Retopologise the parts the player touches**: stairs, ramps, doors, ledges. Scanned
   stairs are noisy and the collision mesh must be clean rectangles, not a scan.
9. **Import** to `game-assets/`, replace the procedural building, keep the old one behind a
   flag until the new one is verified from the same three viewpoints.

### What to capture for the next building

- One full slow loop at eye height, 1.5–2 m from the facade, walking pace.
- One loop at 3–4 m out, to catch the top of the parapet.
- One pass along each long face, camera held level, no fast pans.
- Overlap > 70 % between consecutive frames is the single biggest quality factor.
- Fixed exposure and white balance: auto-exposure flicker between frames hurts texturing.
- Do not walk through shadows fast; the texture baker bakes the shadow in.

### Time and hardware, realistic

- A 6-minute 4K 360 loop (≈ 700 frames → ≈ 4 200 perspective images): alignment is CPU
  bound, roughly 20–60 minutes on a desktop; mesh + texture a few hours.
- Gaussian splat training on the same set: 20 min–2 h on a modern GPU; a 4090 can take
  14 h for a large scene at high splat counts.
- Both fit on a normal desktop. No cloud needed, though a farm helps for whole-campus runs.

### Tools worth installing, all free unless noted

- **Metashape** (paid, has a trial) or **RealityScan** (free, Epic account) — alignment + mesh.
- **COLMAP + GLOMAP** (free) — the open alignment route.
- **Postshot** (free tier) / **LichtFeld Studio** (free, open) / **Brush** (free) — splat
  training.
- **360 Gaussian Pro** (paid) — one-click 360 → splat on Windows.
- **SuperSplat** (free, browser) — clean and crop a splat, export for three.js.
- **Blender** — retopology, normal baking, and exporting GLB. Not installed on this machine
  yet, which is why the stair is still procedural.

### Definition of done for a building

- Silhouette matches the video from the three viewpoints used for the Shri Krishna Bhawan
  stair (ground, side, three-quarter).
- One known dimension verifies: e.g. storey height 3.5 m, riser 0.175 m.
- The player can walk every route the video walks, including the stairs.
- Draw calls and triangle count stay inside the current budget (≈ 1.2 M tris, ≈ 850 calls).
