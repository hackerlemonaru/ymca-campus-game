/**
 * r39 — the pistol-in-hand check, plus a hunt for the stray red box on the lawn.
 *
 *   shots/r39-front-aim.png    front view, aiming
 *   shots/r39-quarter-aim.png  three-quarter view, aiming
 *   shots/r39-front-fire.png   front view, mid-shot
 *
 * The red-box hunt dumps every small, reddish, ground-level mesh in the world, with its
 * position, size and colour, so the offender can be identified by coordinate.
 */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const PORT = process.argv[2] ?? '5173';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
await page.goto(`http://127.0.0.1:${PORT}/?capture=1&dpr=1`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(4000);
await page.evaluate(() => {
  document
    .querySelectorAll('#click-to-play, #loading-screen, #hud, #hud-top, #teleport-panel, #minimap, #weapon-bar, #crosshair, #zone-name, #build-stamp, #perf-overlay, #mc-hotbar, #fps-meter')
    .forEach((el) => el.remove());
  window.__ymcaWorld.hold(true);
});

const info = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.isLocked = true;
  w.player.teleportTo([-176, 0, -24], [-166, 1.45, -24]);
  w.player.setActionState(1, 0, 0);
  w.player.firing = false;
  for (let i = 0; i < 120; i++) w.player.update(1 / 60);
  const r = w.player.character.root;
  return {
    body: r.position.toArray(),
    yaw: r.rotation.y,
    gun: w.player.character.weaponRig.getWorldPosition(new w.THREE.Vector3()).toArray()
  };
});
console.log('body', info.body, 'yaw', info.yaw, 'gun', info.gun);

const [bx, by, bz] = info.body;
const yaw = info.yaw;
const fwd = [-Math.sin(yaw), 0, -Math.cos(yaw)];
const right = [Math.cos(yaw), 0, -Math.sin(yaw)];

const shot = async (name, offF, offR, h, lookH, fov) => {
  await page.evaluate(
    ([bx, by, bz, fwd, right, offF, offR, h, lookH, fov]) => {
      const w = window.__ymcaWorld;
      const c = w.camera;
      c.position.set(bx + fwd[0] * offF + right[0] * offR, by + h, bz + fwd[2] * offF + right[2] * offR);
      c.lookAt(bx, by + lookH, bz);
      c.fov = fov;
      c.updateProjectionMatrix();
      c.updateMatrixWorld(true);
      if (w.weapons) w.weapons.update(1 / 60, 0, { x: 0, y: 0 });
      w.postFx.render(1 / 60);
    },
    [bx, by, bz, fwd, right, offF, offR, h, lookH, fov]
  );
  await page.screenshot({ path: `shots/r39-${name}.png` });
  console.log('shot', name);
};

// Front: looking straight at the chest, from the direction the gun points.
await shot('front-aim', 1.55, 0.15, 1.5, 1.45, 30);
// Three-quarter: 45 degrees to the shooting side.
await shot('quarter-aim', 1.3, 1.05, 1.55, 1.42, 30);
// Side-on, tight: shows the bore line and whether the hand is closed on the grip.
await shot('side-aim', 0.05, 1.15, 1.45, 1.44, 22);
// Mid-shot: same frame as front, with the trigger held.
await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.firing = true;
  for (let i = 0; i < 2; i++) w.player.update(1 / 60);
});
await shot('front-fire', 1.55, 0.15, 1.5, 1.45, 30);

// ---- the stray red box ----------------------------------------------------
const reds = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  const out = [];
  const THREE = w.THREE;
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  w.scene.traverse((o) => {
    const m = o;
    if (!m.isMesh || m.isSprite) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    let c = null;
    for (const mat of mats) {
      if (mat && mat.color) {
        const k = mat.color;
        if (k.r > 0.28 && k.r > k.g * 1.55 && k.r > k.b * 1.45) c = k;
      }
    }
    if (!c) return;
    box.setFromObject(m);
    box.getSize(size);
    const y = (box.min.y + box.max.y) * 0.5;
    if (y > 1.6 || size.y > 1.6 || size.x > 9 || size.z > 9) return;
    out.push({
      name: m.name || m.geometry?.type || 'mesh',
      pos: [+box.min.x.toFixed(1), +box.max.y.toFixed(2), +box.min.z.toFixed(1)],
      size: [+size.x.toFixed(2), +size.y.toFixed(2), +size.z.toFixed(2)],
      col: `#${c.getHexString()}`
    });
  });
  return out.slice(0, 80);
});
console.log('RED MESHES', JSON.stringify(reds, null, 1));

await browser.close();
