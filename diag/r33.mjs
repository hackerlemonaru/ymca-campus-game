import { chromium } from '../node_modules/playwright-core/index.mjs';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 480, height: 360 } });
await page.goto('http://127.0.0.1:5173/?capture=1&dpr=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(2500);
const r = await page.evaluate(() => {
  const ch = window.__ymcaWorld.player.character;
  return { rArm: !!ch.boneRArm, rFore: !!ch.boneRFore, rHand: !!ch.boneRHand, lArm: !!ch.boneLArm, lFore: !!ch.boneLFore };
});
console.log(JSON.stringify(r));
await browser.close();
