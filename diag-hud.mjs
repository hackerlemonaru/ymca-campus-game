/** The HUD: Minecraft-style hotbar, ammo line, crosshair, third-person body. */
import { chromium } from './node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default']
});
const page = await browser.newPage({ viewport: { width: 1280, height: 740 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 200)));
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  document.querySelectorAll('#click-to-play, #loading-screen').forEach((el) => el.remove());
});
await page.waitForTimeout(1200);
await page.screenshot({ path: 'shots/h-hud.png' });
console.log('h-hud');
// aim pose in-game, HUD visible
await page.evaluate(() => {
  const w = window.__ymcaWorld;
  w.player.isLocked = true;
  w.player.setActionState(1, 0, 1);
  for (let i = 0; i < 20; i++) w.player.update(1 / 60);
});
await page.waitForTimeout(600);
await page.screenshot({ path: 'shots/h-hud-aim.png' });
console.log('h-hud-aim');
await browser.close();
