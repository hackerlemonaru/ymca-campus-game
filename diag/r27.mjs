/** v27 check: the civilian body with the gun from the front, the stair from the ground, and fps. */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});

const killHud = async (page) => {
  await page.evaluate(() => {
    document.querySelectorAll('#click-to-play, #loading-screen, #hud, #hud-top, #teleport-panel, #minimap, #weapon-bar, #crosshair, #zone-name, #build-stamp, #perf-overlay, #mc-hotbar').forEach((el) => el.remove());
  });
};

const page = await browser.newPage({ viewport: { width: 1000, height: 720 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));

await page.goto('http://127.0.0.1:5173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
await killHud(page);
await page.evaluate(() => window.__ymcaWorld.hold(true));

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
  await page.screenshot({ path: `shots/r27-${name}.png` });
  console.log('shot', name);
};

// ---- The stair, from the ground where the video walks (2:26-2:58).
await shot('stair-face', [-168, 1.7, 6.0], [-149, 8.0, 6.0], 62);
await shot('stair-look-up', [-160, 1.6, 6.0], [-149, 12.0, 6.0], 68);
await shot('stair-flight', [-156.5, 1.6, 2.5], [-150.5, 3.2, -1.0], 62);

// ---- Body: idle, aim, fire.
const info = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  w.player.isLocked = true;
  w.player.teleportTo([-170, 0, -24], [-160, 1.4, -24]);
  w.player.setActionState(0, 0, 0);
  for (let i = 0; i < 90; i++) w.player.update(1 / 60);
  w.postFx.render(1 / 60);
  const r = w.player.character.root;
  const box = new w.THREE.Box3().setFromObject(r);
  return {
    at: r.position.toArray().map((n) => +n.toFixed(2)),
    yaw: +r.rotation.y.toFixed(2),
    height: +(box.max.y - box.min.y).toFixed(2),
    min: +box.min.y.toFixed(2),
    clips: Object.keys(w.player.character.clips ?? {}),
    gunParent: w.player.character.weaponRig.parent?.name ?? '(none)',
  };
});
console.log('body', JSON.stringify(info));

const [bx, , bz] = info.at;
const fx = -Math.sin(info.yaw);
const fz = -Math.cos(info.yaw);
const at = (d) => [bx + fx * d, 1.25, bz + fz * d];
await shot('body-front-idle', at(2.4), [bx, 1.15, bz], 36);
await shot('body-front-narrow', at(1.9), [bx, 1.35, bz], 30);

// Aim, then fire one shot and capture that exact frame.
const fire = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 40; i++) w.player.update(1 / 60);
  w.postFx.render(1 / 60);
  const before = w.weapons.ammo;
  w.weapons.firing = true;
  for (let i = 0; i < 3; i++) {
    w.player.update(1 / 60);
    w.weapons.update(1 / 60, 0, { x: 0, y: 0 });
  }
  w.weapons.firing = false;
  w.postFx.render(1 / 60);
  return { before, after: w.weapons.ammo, aim: w.weapons.aimAmount };
});
console.log('fire', JSON.stringify(fire));
await shot('body-front-aim', at(2.4), [bx, 1.28, bz], 34);
await shot('body-fire', at(2.1), [bx, 1.3, bz], 32);

// ---- Frame rate at the real (non-capture) URL, 1280x720.
if (process.env.PERF !== '1') {
  await browser.close();
  process.exit(0);
}
const p2 = await browser.newPage({ viewport: { width: 1280, height: 720 } });
p2.on('pageerror', (e) => console.log('[pageerror2]', e.message.slice(0, 200)));
await p2.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded', timeout: 120000 });
await p2.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await p2.waitForTimeout(4000);
const perf = await p2.evaluate(async () => {
  const w = window.__ymcaWorld;
  await new Promise((r) => setTimeout(r, 600));
  const q = w.qualityState();
  const m = await w.measure(150);
  return { q, m };
});
console.log('perf', JSON.stringify(perf));

await browser.close();
