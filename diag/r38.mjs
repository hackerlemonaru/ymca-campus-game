/** Measure where the gun sits relative to the hand and the knuckles. */
import { chromium } from '../node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
await page.goto('http://127.0.0.1:5173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);

const out = await page.evaluate(() => {
  const w = window.__ymcaWorld;
  const T = w.THREE;
  const c = w.player.character;
  w.player.isLocked = true;
  w.player.teleportTo([-176, 0, -24], [-166, 1.4, -24]);
  w.player.setActionState(1, 0, 0);
  for (let i = 0; i < 80; i++) w.player.update(1 / 60);

  const find = (re) => {
    let hit = null;
    c.root.traverse((o) => {
      if (!hit && re.test(o.name)) hit = o;
    });
    return hit;
  };
  const P = (o) => (o ? o.getWorldPosition(new T.Vector3()).toArray().map((v) => +v.toFixed(3)) : null);
  const hand = find(/^hand_r$/i);
  const arm = find(/^upperarm_r$/i);
  const fore = find(/^lowerarm_r$/i);
  const knuckles = (hand ? hand.children : []).filter((o) => /^(index|middle|ring|pinky)/i.test(o.name));
  const lhand = find(/^hand_l$/i);
  const larm = find(/^upperarm_l$/i);
  const lfore = find(/^lowerarm_l$/i);
  const sh = larm ? larm.getWorldPosition(new T.Vector3()) : null;
  const el = lfore ? lfore.getWorldPosition(new T.Vector3()) : null;
  const wr = lhand ? lhand.getWorldPosition(new T.Vector3()) : null;
  const gp = c.weaponRig.getWorldPosition(new T.Vector3());
  const chain = sh && el && wr ? {
    upper: +sh.distanceTo(el).toFixed(3),
    fore: +el.distanceTo(wr).toFixed(3),
    shoulderToGun: +sh.distanceTo(gp).toFixed(3),
    elbowToGun: +el.distanceTo(gp).toFixed(3),
    wristToGun: +wr.distanceTo(gp).toFixed(3),
  } : null;
  const gun = c.weaponRig;
  const gunBox = new T.Box3().setFromObject(gun);
  return {
    arm: P(arm),
    fore: P(fore),
    hand: P(hand),
    knuckles: knuckles.map((k) => ({ n: k.name, p: P(k), local: k.position.toArray().map((v) => +v.toFixed(4)) })),
    gunRig: P(gun),
    gunRigLocal: gun.position.toArray().map((v) => +v.toFixed(4)),
    gunBox: { min: gunBox.min.toArray().map((v) => +v.toFixed(3)), max: gunBox.max.toArray().map((v) => +v.toFixed(3)) },
    larm: P(larm),
    lfore: P(lfore),
    lhand: P(lhand),
    chain,
    distLHandToGun: lhand && gun ? +lhand.getWorldPosition(new T.Vector3()).distanceTo(gun.getWorldPosition(new T.Vector3())).toFixed(3) : null,
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
