import { chromium } from './node_modules/playwright-core/index.mjs';
const url = process.argv[2] || 'http://127.0.0.1:5173/?capture=1&dpr=1';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default']
});
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(3000);
console.log(
  await page.evaluate(() =>
    JSON.stringify({
      mapReady: window.__ymcaWorld.mapReady(),
      stats: window.__ymcaWorld.shadowMapStats(),
      audit: window.__ymcaWorld.shadowAudit()
    })
  )
);
await browser.close();
