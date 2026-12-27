/**
 * Evidence for the Harper body + Poly Haven guns.
 *   front face close-up, aim, fire, mid weapon-switch, the new rifle, and the stair.
 */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const PORT = process.argv[2] ?? '5173';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 720 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', (m) => {
  const t = m.text();
  if (/error|warn|fail/i.test(t)) console.log('[console]', t.slice(0, 200));
});
await page.goto(`http://127.0.0.1:${PORT}/?capture=1&dpr=1`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(4000);
await page.evaluate(() => {
  document.querySelectorAll('#click-to-play, #loading-screen, #hud, #hud-top, #teleport-panel, #minimap, #weapon-bar, #crosshair, #zone-name, #build-stamp, #perf-overlay, #mc-hotbar').forEach((el) => el.remove());
  window.__ymcaWorld.hold(true);
});

const shot = async (name, pos, look, fov) => {
  await page.evaluate(([pos, look, fov]) => {
    const w = window.__ymcaWorld;
    const c = w.camera;
    c.position.set(pos[0], pos[1], pos[2]);
    c.lookAt(look[0], look[1], look[2]);
    c.fov = fov;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    w.postFx.render(1 / 60);
  }, [pos, look, fov]);
  await page.screenshot({ path: `shots/r36-${name}.png` });
  console.log('shot', name);
};

const at = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.isLocked = true;
  w.player.teleportTo([-176, 0, -24], [-166, 1.4, -24]);
  w.player.setActionState(0, 0, 0);
  for (let i = 0; i < 90; i++) w.player.update(1 / 60);
  const r = w.player.character.root;
  return { body: r.position.toArray(), yaw: r.rotation.y, gun: w.player.character.weaponRig.getWorldPosition(new w.THREE.Vector3()).toArray() };
});
const [bx, , bz] = at.body;
const F = [1, 0];
const S = [0, 1];
const D = 2.9;
const ang = (32 * Math.PI) / 180;
const cx = bx + (F[0] * Math.cos(ang) + S[0] * Math.sin(ang)) * D;
const cz = bz + (F[1] * Math.cos(ang) + S[1] * Math.sin(ang)) * D;

// Face close-up — the whole point of the model swap.
await shot('face', [bx + 0.85, 1.62, bz + 0.55], [bx, 1.6, bz], 26);
await shot('front-idle', [cx, 1.28, cz], [bx, 1.2, bz], 38);

await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 45; i++) w.player.update(1 / 60);
});
const a2 = (55 * Math.PI) / 180;
const cx2 = bx + (F[0] * Math.cos(a2) + S[0] * Math.sin(a2)) * D;
const cz2 = bz + (F[1] * Math.cos(a2) + S[1] * Math.sin(a2)) * D;
await shot('front-aim', [cx2, 1.36, cz2], [bx, 1.28, bz], 36);

const fire = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  const before = w.weapons.ammo;
  w.weapons.firing = true;
  for (let i = 0; i < 3; i++) {
    w.player.update(1 / 60);
    w.weapons.update(1 / 60, 0, { x: 0, y: 0 });
  }
  w.weapons.firing = false;
  return { before, after: w.weapons.ammo };
});
console.log('fire', JSON.stringify(fire));
await shot('front-fire', [cx, 1.34, cz], [bx, 1.28, bz], 34);

// Weapon switch: start the swap, pose the body at its mid-point, shoot that frame.
await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 20; i++) w.player.update(1 / 60);
});
await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  await w.weapons.select(2);
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 6; i++) w.player.update(1 / 60);
});
// Walk the swap timer forward a few frames at a time and shoot each stage, so the
// put-away / pull-out is visible instead of being asserted.
for (let step = 0; step < 3; step++) {
  const p = await page.evaluate(() => {
    const w = window.__ymcaWorld;
    for (let i = 0; i < 5; i++) {
      w.weapons.update(1 / 60, 0, { x: 0, y: 0 });
      w.player.setActionState(1, 0, w.weapons.switchProgress);
      w.player.update(1 / 60);
    }
    return w.weapons.switchProgress;
  });
  console.log('switchProgress', p.toFixed(2));
  await shot(`switch-${step + 1}`, [cx2, 1.36, cz2], [bx, 1.28, bz], 36);
}
// Let the swap finish, then show the revolver in hand.
await page.evaluate(() => {
  const w = window.__ymcaWorld;
  for (let i = 0; i < 40; i++) {
    w.weapons.update(1 / 60, 0, { x: 0, y: 0 });
    w.player.setActionState(1, 0, w.weapons.switchProgress);
    w.player.update(1 / 60);
  }
});
await shot('after-switch', [cx2, 1.36, cz2], [bx, 1.28, bz], 36);

// The new sniper.
const rifle = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  await w.weapons.select(7);
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 40; i++) w.player.update(1 / 60);
  return { name: w.weapons.current.name, ammo: w.weapons.ammo };
});
console.log('rifle', JSON.stringify(rifle));
await shot('rifle-aim', [cx2, 1.36, cz2], [bx, 1.28, bz], 40);

// The stair, from the ground, where the video walks past it (2:26 - 2:58).
await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  await w.weapons.select(1);
});
await shot('stair-ground', [-167, 1.7, 5.0], [-149, 9.0, 6.0], 62);
await shot('stair-ground-2', [-163, 1.6, 17.0], [-149, 8.0, 5.0], 58);

await browser.close();
