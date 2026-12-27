/** Real frame timing on the machine, on whichever port is given. */
import { chromium } from './node_modules/playwright-core/index.mjs';

const url = process.argv[2] || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=default']
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__ymcaWorld !== undefined', null, { timeout: 240000 });
await page.waitForTimeout(4000);
const gpu = await page.evaluate(() => {
  const gl = window.__ymcaWorld.renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
});
const m = await page.evaluate(() => window.__ymcaWorld.measure(150));
const q = await page.evaluate(() => window.__ymcaWorld.qualityState());
console.log(url, '|', gpu, '|', JSON.stringify(m), '|', JSON.stringify(q));
await browser.close();
