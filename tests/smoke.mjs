// npm test: opens First Light in the Chrome that is installed and checks that it loads, draws and reports no errors.
// SOFTWARE=1 draws without a graphics chip (slow, for servers). NETWORK=1 lets the page reach map, search and forecast services.
// CHROME=/path/to/chrome picks another browser. Pictures go to tests/out/.
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), OUT = join(ROOT, 'tests', 'out');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const missing = new Set(); let failed = 0;
const result = (ok, name, more = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${more ? '  ' + more : ''}`); };

// Every script must parse
const scripts = (function walk(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (/^(\.git|node_modules|workshop|tests)$/.test(e.name) ? [] : walk(join(dir, e.name))) : /\.m?js$/.test(e.name) ? [join(dir, e.name)] : []); })(ROOT);
const bad = []; for (const f of scripts) { const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: await readFile(f) }); if (r.status) bad.push(f.slice(ROOT.length + 1)); }
result(!bad.length, `${scripts.length} scripts parse`, bad.join(', '));
// In a shader, pow() of a negative number is undefined: Apple's chips give no number and smear the picture. Square by multiplying
const risky = []; for (const f of scripts) for (const m of (await readFile(f, 'utf8')).matchAll(/\bpow\((?!max|abs)[^,;]*-[^,;]*, 2\.\)/g)) risky.push(f.slice(ROOT.length + 1) + ': ' + m[0]);
result(!risky.length, 'no pow() of a negative in shaders', risky.join(', '));

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = normalize(join(ROOT, path === '/' ? 'index.html' : path));
  try { if (!file.startsWith(ROOT + sep)) throw 0; const body = await readFile(file); res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body); }
  catch { missing.add(path); res.writeHead(404); res.end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${server.address().port}`;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), args: process.env.SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [] });
async function visit(name, place, city) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => /^(city|Left)/.test(m.text()) && errors.push(m.text()));
  if (!process.env.NETWORK) await page.route(u => u.origin !== base, r => r.abort());
  await page.addInitScript(id => localStorage.setItem('first-light-2', JSON.stringify({ place: id })), place);
  try {
    await page.goto(`${base}/index.html?q=1`); await page.waitForFunction(() => window.FL?.T, null, { timeout: 120000 });
    // Nothing is drawn while things load, so that a machine without a graphics chip keeps up
    await page.evaluate(() => { FL.realDraw = FL.scene.draw; FL.scene.draw = () => 0; });
    // The city's count only changes when it is drawn, so look at it every few seconds
    for (let i = 0; i < (city ? 15 : 1); i++) { await page.waitForTimeout(city ? 8000 : 4000); if (city && await page.evaluate(() => { FL.scene.draw = FL.realDraw; FL.draw(); FL.scene.draw = () => 0; return FL.scene.city.stats.tris; }) > 250000) break; }
    const got = await page.evaluate(() => {
      FL.scene.draw = FL.realDraw; FL.setTime(Math.round(FL.day.set) - 40); FL.draw(); FL.draw();
      const c = document.getElementById('c'), url = c.toDataURL('image/jpeg', .9), s = document.createElement('canvas'); s.width = s.height = 32;
      const g = s.getContext('2d'); FL.draw(); g.drawImage(c, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; FL.scene.draw = () => 0;
      let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      const gl = FL.scene.gl, x = gl.getExtension('WEBGL_debug_renderer_info');
      return { url, range: Math.round(hi - lo), place: FL.S.place, triangles: FL.scene.city?.stats?.tris, glError: gl.getError(), graphics: x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL) };
    });
    writeFileSync(join(OUT, name + '.jpg'), Buffer.from(got.url.split(',')[1], 'base64')); delete got.url;
    result(got.place === place && got.range > 20 && (!city || got.triangles > 250000) && !got.glError && !errors.length, name, JSON.stringify({ ...got, errors }));
  } catch (e) { result(false, name, [e.message.split('\n')[0], ...errors].join(' | ')); }
  return page;
}
const page = await visit('ravens-roost', 'ravens-roost', false);
try {
  await page.evaluate(() => FL.setView('map')); await page.waitForFunction(() => FL.map, null, { timeout: 60000 }); await page.waitForTimeout(3000);
  await page.screenshot({ path: join(OUT, 'map.jpg'), type: 'jpeg' }); result(await page.evaluate(() => FL.S.view === 'map'), 'sunset map opens');
} catch (e) { result(false, 'sunset map opens', e.message.split('\n')[0]); }
await page.close(); await (await visit('alamo-square', 'alamo-square', true)).close();
result(!missing.size, 'no missing files', [...missing].join(', '));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : 'All passed'); process.exit(failed ? 1 : 0);
