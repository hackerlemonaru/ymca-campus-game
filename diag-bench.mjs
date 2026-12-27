/** Stage bench: which part of the frame costs the milliseconds. */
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
await page.waitForTimeout(3000);
await page.evaluate(() => window.__ymcaWorld.quality('high'));
const b = await page.evaluate(() => window.__ymcaWorld.bench(50));
const keys = [
  'gpu', 'none', 'scene', 'post', 'basicMat', 'noShadow', 'noFog', 'aniso1',
  'submittedCalls', 'submittedTris', 'totalTris', 'meshes', 'leftBy', 'byMaterial', 'js', 'callsNoShadowPass'
];
const out = {};
for (const k of keys) if (b[k] !== undefined) out[k] = b[k];
console.log(JSON.stringify(out, null, 1));
await browser.close();
