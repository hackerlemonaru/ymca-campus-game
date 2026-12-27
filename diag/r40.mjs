/** r40 — find the stray low box on the grass: small, near-grade, brick/soil/red materials. */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const PORT = process.argv[2] ?? '5173';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
await page.goto(`http://127.0.0.1:${PORT}/?capture=1&dpr=1`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(4000);

const out = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  const THREE = w.THREE;
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const hits = [];
  w.scene.traverse((o) => {
    if (!o.isMesh || o.isSprite) return;
    box.setFromObject(o);
    box.getSize(size);
    if (size.x > 6 || size.z > 6 || size.y > 1.3 || size.y < 0.15) return;
    const y = box.min.y;
    if (y > 0.9) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const names = mats.map((m) => `${m.name || '?'}${m.map ? '+map' : ''}`);
    if (!names.some((n) => /brick|planter|soil|red|paver|granite|concrete|trim/i.test(n))) return;
    hits.push({
      mat: names.join(','),
      pos: [+box.min.x.toFixed(1), +y.toFixed(2), +box.min.z.toFixed(1)],
      size: [+size.x.toFixed(2), +size.y.toFixed(2), +size.z.toFixed(2)]
    });
  });
  return hits;
});
console.log('CANDIDATES', JSON.stringify(out, null, 0));
await browser.close();
