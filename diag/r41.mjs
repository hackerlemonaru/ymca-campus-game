/** r41 — B12 aerial (compare with the user's img-1) and a look round its grounds. */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const PORT = process.argv[2] ?? '5173';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
await page.goto(`http://127.0.0.1:${PORT}/?capture=1&dpr=1`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(4000);
await page.evaluate(() => {
  document
    .querySelectorAll('#click-to-play, #loading-screen, #hud, #hud-top, #teleport-panel, #minimap, #weapon-bar, #crosshair, #zone-name, #build-stamp, #perf-overlay, #mc-hotbar, #fps-meter')
    .forEach((el) => el.remove());
  window.__ymcaWorld.hold(true);
});

const shot = async (name, pos, look, fov) => {
  await page.evaluate(
    ([pos, look, fov]) => {
      const w = window.__ymcaWorld;
      const c = w.camera;
      c.position.set(pos[0], pos[1], pos[2]);
      c.lookAt(look[0], look[1], look[2]);
      c.fov = fov;
      c.updateProjectionMatrix();
      c.updateMatrixWorld(true);
      w.postFx.render(1 / 60);
    },
    [pos, look, fov]
  );
  await page.screenshot({ path: `shots/r41-${name}.png` });
  console.log('shot', name);
};

// Entrance elevation from the avenue: the 5 m setback should now be visible.
await shot('b12-front', [-140, 12, -48], [-140, 6, 10], 46);
// Aerial like the user's img-1.
await shot('b12-aerial', [-176, 46, -46], [-138, 4, 14], 48);
// West lawn, ground level, looking north along the block.
await shot('b12-west-lawn', [-166, 1.7, 34], [-152, 1.4, 6], 55);
// The suspicious low block on the west lawn (candidate for the user's img-2 red box).
await shot('b12-west-probe', [-160, 2.4, 19], [-149, 0.5, 19], 40);

await browser.close();
