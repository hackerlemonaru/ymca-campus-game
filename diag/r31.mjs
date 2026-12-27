/** Try four grip offsets and shoot each, so the pistol can be placed in the palm by eye. */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 640 } });
await page.goto('http://127.0.0.1:5173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  document.querySelectorAll('#click-to-play, #loading-screen, #hud, #hud-top, #teleport-panel, #minimap, #weapon-bar, #crosshair, #zone-name, #build-stamp, #perf-overlay, #mc-hotbar').forEach((el) => el.remove());
  window.__ymcaWorld.hold(true);
});

const base = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.isLocked = true;
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 60; i++) w.player.update(1 / 60);
  const rig = w.player.character.weaponRig;
  rig.updateWorldMatrix(true, true);
  const hp = rig.parent.getWorldPosition(new w.THREE.Vector3());
  return hp.toArray();
});

const cands = [
  [0.045, 0, -0.03],
  [0.075, 0, -0.03],
  [0.075, 0, 0.02],
  [0.11, 0, 0.0],
  [0.075, 0.03, 0.0],
];

for (let i = 0; i < cands.length; i++) {
  const [hx, hy, hz] = base;
  const c = cands[i];
  await page.evaluate(([c, hx, hy, hz]) => {
    const w = window.__ymcaWorld;
    w.player.character.weaponRig.position.set(c[0], c[1], c[2]);
    const cam = w.camera;
    // Look at the hand from the side so the grip is obvious.
    cam.position.set(hx + 0.75, hy + 0.22, hz + 0.75);
    cam.lookAt(hx, hy, hz);
    cam.fov = 30;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    w.postFx.render(1 / 60);
  }, [c, hx, hy, hz]);
  await page.screenshot({ path: `shots/r30-grip${i}.png` });
  console.log('grip', i, JSON.stringify(c));
}

await browser.close();
