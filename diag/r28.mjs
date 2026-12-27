/** Diagnostics for the Michelle body: where the feet/head actually end up, and why. */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
await page.goto('http://127.0.0.1:5173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
await page.evaluate(() => window.__ymcaWorld.hold(true));

const out = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  const T = w.THREE;
  const r = w.player.character.root;
  w.player.isLocked = true;
  w.player.setActionState(0, 0, 0);
  for (let i = 0; i < 60; i++) w.player.update(1 / 60);

  const v = new T.Vector3();
  const pick = (re) => {
    let o = null;
    r.traverse((n) => {
      if (!o && n.isBone && re.test(n.name)) o = n;
    });
    return o;
  };
  const y = (bone) => {
    if (!bone) return null;
    bone.getWorldPosition(v);
    return +v.y.toFixed(3);
  };
  const model = r.children.find((c) => c.type === 'Group' || c.type === 'Object3D');
  const idx = r.children.map((c) => `${c.name || c.type}@${c.scale.x.toFixed(3)}`);

  // Which clip tracks carry position, and what the hips position track looks like.
  const clips = [];
  const mixer = w.player.character.mixer;
  return {
    rootY: +r.position.y.toFixed(3),
    children: idx,
    meshScale: +(model?.scale.x ?? 0).toFixed(3),
    hips: y(pick(/Hips$/)),
    head: y(pick(/Head$/)),
    footL: y(pick(/LeftFoot$/)),
    footR: y(pick(/RightFoot$/)),
    toeL: y(pick(/LeftToeBase$/)),
    clips: mixer ? Object.keys(w.player.character.clips) : [],
    hipsPosTrack: (() => {
      const a = w.player.character.clips.idle;
      const clip = a?.getClip();
      const t = clip?.tracks.find((k) => /Hips\.position/.test(k.name));
      if (!t) return 'none';
      return { name: t.name, values: Array.from(t.values).slice(0, 9).map((n) => +n.toFixed(3)) };
    })(),
    bindHips: (() => {
      const b = pick(/Hips$/);
      return b ? b.position.toArray().map((n) => +n.toFixed(3)) : null;
    })(),
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
