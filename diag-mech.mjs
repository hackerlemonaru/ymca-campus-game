/** Mechanics: grenade throw + blast, fly off = fall to ground, weapon swap state. */
import { chromium } from './node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default']
});
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
await page.goto('http://127.0.0.1:5173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);

// ---- Grenade: slot 9, fire, fuse, blast ----
const grenade = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  await w.weapons.select(9);
  const before = { ammo: w.weapons.ammo, cls: w.weapons.current.cls };
  w.player.isLocked = true;
  w.weapons.firing = true;
  for (let i = 0; i < 4; i++) w.weapons.update(1 / 60, 0, { x: 0, y: 0 });
  w.weapons.firing = false;
  const d = w.weapons.opts.destruction;
  const inFlight = d.grenades.length;
  const ammoAfter = w.weapons.ammo;
  // run the fuse out
  let blasts = 0;
  const orig = d.triggerExplosion.bind(d);
  d.triggerExplosion = (c, r) => {
    blasts++;
    return orig(c, r);
  };
  for (let i = 0; i < 140; i++) d.update(1 / 60);
  return { before, inFlight, ammoAfter, blasts, left: d.grenades.length };
});
console.log('grenade', JSON.stringify(grenade));

// ---- Fly off: the body falls, no damage ----
const fly = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  const p = w.player;
  p.isLocked = true;
  p.toggleFlyMode();
  const hidden = !p.character.root.visible;
  p.camera.position.set(-184, 24, -24);
  const fallingFrom = 24;
  p.toggleFlyMode();
  const shownAt = +p.feetY.toFixed(2);
  const visibleAgain = p.character.root.visible;
  let n = 0;
  for (let i = 0; i < 300 && !p['onGround']; i++) {
    p.update(1 / 60);
    n++;
  }
  return {
    hiddenInFly: hidden,
    visibleAgain,
    shownAt,
    landedFeetY: +p.feetY.toFixed(2),
    frames: n,
    grounded: p['onGround'],
    height: fallingFrom
  };
});
console.log('fly', JSON.stringify(fly));

// ---- Swap animation state ----
const swap = await page.evaluate(async () => {
  const w = window.__ymcaWorld;
  await w.weapons.select(5);
  const s0 = w.weapons.switchProgress;
  for (let i = 0; i < 30; i++) w.weapons.update(1 / 60, 0, { x: 0, y: 0 });
  return { atSelect: +s0.toFixed(2), afterHalfSecond: +w.weapons.switchProgress.toFixed(2), name: w.weapons.current.name };
});
console.log('swap', JSON.stringify(swap));

await browser.close();
