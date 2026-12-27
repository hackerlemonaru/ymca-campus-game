/** Where is the gun relative to the palm, in the hand bone's own space? */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
await page.goto('http://127.0.0.1:5173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
await page.evaluate(() => window.__ymcaWorld.hold(true));

const out = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  const T = w.THREE;
  w.player.isLocked = true;
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 60; i++) w.player.update(1 / 60);

  const rig = w.player.character.weaponRig;
  const hand = rig.parent;
  rig.updateWorldMatrix(true, true);
  const v = new T.Vector3();
  const hp = hand.getWorldPosition(new T.Vector3());
  const hs = hand.getWorldScale(new T.Vector3());
  const box = new T.Box3().setFromObject(rig);
  const gc = box.getCenter(new T.Vector3());
  const gs = box.getSize(new T.Vector3());
  // Hand bone's world quaternion, to express the world delta in bone space.
  const hq = hand.getWorldQuaternion(new T.Quaternion());
  const deltaWorld = gc.clone().sub(hp);
  const deltaLocal = deltaWorld.clone().applyQuaternion(hq.clone().invert()).divide(hs);
  return {
    hand: hp.toArray().map((n) => +n.toFixed(3)),
    handScale: hs.toArray().map((n) => +n.toFixed(4)),
    gunCenter: gc.toArray().map((n) => +n.toFixed(3)),
    gunSize: gs.toArray().map((n) => +n.toFixed(3)),
    deltaLocal: deltaLocal.toArray().map((n) => +n.toFixed(4)),
    rigLocalPos: rig.position.toArray().map((n) => +n.toFixed(4)),
    handQuat: hq.toArray().map((n) => +n.toFixed(3)),
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
