/** Stair only: ground/side views to compare against the 2:26-2:58 video frames. */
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
  await page.screenshot({ path: `shots/r37-${name}.png` });
  console.log('shot', name);
};

await shot('stair-ground', [-167, 1.7, 5.0], [-149, 9.0, 6.0], 62);
await shot('stair-ground-2', [-163, 1.6, 17.0], [-149, 8.0, 5.0], 58);
// Side-on, framed the way the video walks past it: whole stair, ground to roof.
await shot('stair-side', [-176, 2.2, -2.0], [-152, 9.5, 2.0], 55);

// Can the player still climb it? Walk into the flight and report the ground height.
const climb = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  w.player.isLocked = true;
  const start = [-158.5, 0, 8.0];
  w.player.teleportTo(start, [-150, 1.2, 6.0]);
  // Face the stair (−X) and hold forward.
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
  const ys = [];
  for (let i = 0; i < 180; i++) {
    w.player.update(1 / 60);
    if (i % 30 === 0) ys.push(Number(w.player.character.root.position.y.toFixed(2)));
  }
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
  return { ys, pos: w.player.character.root.position.toArray().map((v) => Number(v.toFixed(1))) };
});
console.log('climb', JSON.stringify(climb));
await browser.close();
