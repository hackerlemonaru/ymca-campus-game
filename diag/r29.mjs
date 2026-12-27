/** Close-ups: the gun in the hand, the aim pose from the front-right, and the walk. */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 720 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
await page.goto('http://127.0.0.1:5173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  document.querySelectorAll('#click-to-play, #loading-screen, #hud, #hud-top, #teleport-panel, #minimap, #weapon-bar, #crosshair, #zone-name, #build-stamp, #perf-overlay, #mc-hotbar').forEach((el) => el.remove());
  window.__ymcaWorld.hold(true);
});

const shot = async (name, pos, look, fov = 60) => {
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
  await page.screenshot({ path: `shots/r29-${name}.png` });
  console.log('shot', name);
};

// Where is the gun in world space?
const gun = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  const T = w.THREE;
  w.player.isLocked = true;
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 60; i++) w.player.update(1 / 60);
  const rig = w.player.character.weaponRig;
  const box = new T.Box3().setFromObject(rig);
  const size = new T.Vector3();
  box.getSize(size);
  const c = new T.Vector3();
  box.getCenter(c);
  rig.updateWorldMatrix(true, true);
  return {
    body: w.player.character.root.position.toArray().map((n) => +n.toFixed(2)),
    gunCenter: c.toArray().map((n) => +n.toFixed(2)),
    gunSize: size.toArray().map((n) => +n.toFixed(3)),
    children: rig.children.length,
  };
});
console.log('gun', JSON.stringify(gun));

const [bx, , bz] = gun.body;
const gx = gun.gunCenter[0];
const gz = gun.gunCenter[2];
// The body faces +X here (yaw -1.57). Front = +X. Right (his left) = ... shoot from +X and
// a little to the side so the pistol is seen in profile.
const FX = 1;
const PZ = 1;
const dir = (fx, pz) => {
  const l = Math.hypot(fx, pz);
  return [fx / l, pz / l];
};
const [ux, uz] = dir(FX, PZ);
const side = [-uz, ux];

await shot('gun-close', [gx + ux * 0.9 + side[0] * 0.45, 1.25, gz + uz * 0.9 + side[1] * 0.45], [gx, 1.2, gz], 32);
await shot('front-3q', [bx + ux * 2.6 + side[0] * 1.7, 1.35, bz + uz * 2.6 + side[1] * 1.7], [bx, 1.25, bz], 40);
await shot('front-full', [bx + ux * 3.4, 1.3, bz + uz * 3.4], [bx, 1.25, bz], 38);

// Walking mid-stride.
await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.setActionState(0, 0, 0);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
  for (let i = 0; i < 22; i++) w.player.update(1 / 60);
});
const walk = await page.evaluate(() => window.__ymcaWorld.player.character.root.position.toArray().map((n) => +n.toFixed(2)));
await shot('walk-3q', [walk[0] + ux * 2.6 + side[0] * 1.7, 1.35, walk[2] + uz * 2.6 + side[1] * 1.7], [walk[0], 1.25, walk[2]], 40);
await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' })));

await browser.close();
