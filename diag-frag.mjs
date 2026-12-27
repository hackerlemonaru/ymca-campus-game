/** Which layer of the frame costs the fragment time: sky, vegetation, decals, post. */
import { chromium } from './node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default']
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  window.__ymcaWorld.hold(true);
  window.__ymcaWorld.quality('high');
});

const out = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  const time = (frames, work) =>
    new Promise((res) => {
      const t = [];
      let last = performance.now();
      let n = -1;
      const tick = () => {
        const now = performance.now();
        if (n >= 0) t.push(now - last);
        last = now;
        n++;
        if (n < frames) {
          work();
          requestAnimationFrame(tick);
          return;
        }
        const s = t.slice(Math.floor(t.length / 3)).sort((a, b) => a - b);
        res(+s[Math.floor(s.length / 2)].toFixed(2));
      };
      requestAnimationFrame(tick);
    });

  const R = {};

  // find the sky mesh and every instanced mesh
  let skyMesh = null;
  const inst = [];
  w.scene.traverse((o) => {
    if (o.isInstancedMesh) inst.push(o);
    if (!skyMesh && o.isMesh && o.geometry?.type === 'SphereGeometry' && o.material?.side === 1 && o.scale.x > 100) skyMesh = o;
  });
  R.instanced = inst.length;

  R.base = await time(50, () => w.postFx.render(1 / 60));
  R.noPost = await time(50, () => w.renderer.render(w.scene, w.camera));

  if (skyMesh) {
    skyMesh.visible = false;
    R.noSky = await time(50, () => w.postFx.render(1 / 60));
    skyMesh.visible = true;
  } else R.noSky = 'not found';

  for (const m of inst) m.visible = false;
  R.noVegetation = await time(50, () => w.postFx.render(1 / 60));
  for (const m of inst) m.visible = true;

  w.decals(false);
  R.noDecals = await time(50, () => w.postFx.render(1 / 60));
  w.decals(true);

  // composer resolution 0.7 as the last-resort lever
  w.renderer.setPixelRatio(1);
  w.postFx.setSize(Math.round(window.innerWidth * 0.7), Math.round(window.innerHeight * 0.7));
  R.composer70 = await time(50, () => w.postFx.render(1 / 60));
  w.postFx.setSize(window.innerWidth, window.innerHeight);

  return R;
});
console.log(JSON.stringify(out));
await browser.close();
