/** v26 check: the civilian body with the gun from the front, the stair from the ground, and fps. */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 720 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
page.on('console', (m) => {
  if (m.type() === 'error') console.log('[console]', m.text().slice(0, 200));
});

await page.goto('http://127.0.0.1:5173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  document.querySelectorAll('#click-to-play, #loading-screen').forEach((el) => el.remove());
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
  await page.screenshot({ path: `shots/r26-${name}.png` });
  console.log('shot', name);
};

// ---- The stair, from the ground where the video walks (2:26-2:58).
await shot('stair-face', [-168, 1.7, 6.0], [-149, 8.0, 6.0], 62);
await shot('stair-look-up', [-160, 1.6, 6.0], [-149, 12.0, 6.0], 68);
await shot('stair-3q', [-164, 1.7, 19.0], [-149, 7.0, 6.0], 55);
await shot('stair-flight', [-156.5, 1.6, 2.5], [-150.5, 3.2, -1.0], 62);

// ---- Body: aim, then fire, seen from the front and from the aiming side.
const info = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  w.player.isLocked = true;
  w.player.teleportTo([-170, 0, -24], [-160, 1.4, -24]);
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 90; i++) w.player.update(1 / 60);
  w.postFx.render(1 / 60);
  const r = w.player.character.root;
  const bones = [];
  r.traverse((o) => {
    if (o.isBone && /FistR|UpperArmR|LowerArmR|RightHand/.test(o.name)) bones.push(o.name);
  });
  return {
    at: r.position.toArray().map((n) => +n.toFixed(2)),
    yaw: +r.rotation.y.toFixed(2),
    bones,
    gunParent: w.player.character.weaponRig.parent?.name ?? '(none)',
    meshes: (() => { let n = 0; r.traverse((o) => { if (o.isMesh) n++; }); return n; })(),
  };
});
console.log('body', JSON.stringify(info));

const [bx, , bz] = info.at;
// The body faces yaw; where does it look?
const yaw = info.yaw;
const fx = -Math.sin(yaw);
const fz = -Math.cos(yaw);
const front = (d) => [bx + fx * d, 1.25, bz + fz * d];
await shot('body-front', front(2.6), [bx, 1.35, bz], 38);
await shot('body-3q', [bx + fx * 1.9 - fz * 1.5, 1.35, bz + fz * 1.9 + fx * 1.5], [bx, 1.3, bz], 40);

// Fire a shot and grab the same frame: muzzle flash + ammo.
const fireRes = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  const before = w.weapons.ammo;
  w.weapons.firing = true;
  for (let i = 0; i < 4; i++) {
    w.player.update(1 / 60);
    w.weapons.update(1 / 60, 0, { x: 0, y: 0 });
  }
  w.weapons.firing = false;
  w.postFx.render(1 / 60);
  return { before, after: w.weapons.ammo };
});
console.log('fire', JSON.stringify(fireRes));
await shot('body-fire', front(2.6), [bx, 1.35, bz], 34);

// ---- Frame rate, measured at the real viewport.
const perf = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  w.hold(false);
  window.__ymcaWorld.quality('high');
  await new Promise((r) => setTimeout(r, 800));
  const q = w.qualityState();
  const m = await w.measure(120);
  return { q, m };
});
console.log('perf', JSON.stringify(perf));

await browser.close();
