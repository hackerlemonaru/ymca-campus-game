/** Final evidence: front view holding the gun (idle + aim + fire), walk, and the stair. */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 720 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
await page.goto('http://127.0.0.1:4173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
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
  await page.screenshot({ path: `shots/prod-${name}.png` });
  console.log('shot', name);
};

// The stair, from the ground, where the video walks past it (2:26 - 2:58).
await shot('stair-ground', [-167, 1.7, 5.0], [-149, 9.0, 6.0], 62);
await shot('stair-ground-2', [-163, 1.6, 17.0], [-149, 8.0, 5.0], 58);
await shot('stair-flight-close', [-156.0, 1.7, 1.0], [-150.8, 3.6, -1.6], 60);

// The body, from the front, holding the gun.
const at = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.isLocked = true;
  w.player.teleportTo([-176, 0, -24], [-166, 1.4, -24]);
  w.player.setActionState(0, 0, 0);
  for (let i = 0; i < 80; i++) w.player.update(1 / 60);
  const r = w.player.character.root;
  const g = w.player.character.weaponRig;
  const gp = g.getWorldPosition(new w.THREE.Vector3());
  return { body: r.position.toArray(), yaw: r.rotation.y, gun: gp.toArray() };
});
const [bx, , bz] = at.body;
// Body forward is +X for yaw -1.57. Stand in front of him and 30 degrees to his right so
// the pistol is seen in profile rather than end-on.
const F = [1, 0];
const S = [0, 1];
const D = 2.9;
const ang = (32 * Math.PI) / 180;
const cx = bx + (F[0] * Math.cos(ang) + S[0] * Math.sin(ang)) * D;
const cz = bz + (F[1] * Math.cos(ang) + S[1] * Math.sin(ang)) * D;

await shot('front-idle', [cx, 1.28, cz], [bx, 1.2, bz], 38);

// Aim, then fire.
await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 40; i++) w.player.update(1 / 60);
});
await shot('front-aim', [cx, 1.34, cz], [bx, 1.28, bz], 36);
// A 55-degree view, so the aimed pistol is seen along its side and the face still reads.
const a2 = (55 * Math.PI) / 180;
await shot(
  'front-aim-3q',
  [bx + (F[0] * Math.cos(a2) + S[0] * Math.sin(a2)) * D, 1.36, bz + (F[1] * Math.cos(a2) + S[1] * Math.sin(a2)) * D],
  [bx, 1.28, bz],
  36
);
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

// Walking, mid-stride.
await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.setActionState(0, 0, 0);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
  for (let i = 0; i < 20; i++) w.player.update(1 / 60);
});
const wlk = await page.evaluate(() => window.__ymcaWorld.player.character.root.position.toArray());
await shot('walk', [wlk[0] + Math.cos(ang) * 3.0, 1.3, wlk[2] + Math.sin(ang) * 3.0], [wlk[0], 1.2, wlk[2]], 40);
await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' })));

await browser.close();
