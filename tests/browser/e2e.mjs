// Headless-Chromium end-to-end check.  Usage: node tests/browser/e2e.mjs <assetsDir>
// Requires Playwright + Chromium (not an app dependency). <assetsDir> holds bundle.js, hum.wav, img_*.png, yolo_ref.json, ref_band.npy.json
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(process.env.PLAYWRIGHT_REQUIRE ?? '/home/claude/.npm-global/lib/node_modules/');
const { chromium } = require('playwright');
const assets = process.argv[2] ?? '/tmp/e2e';
const root = new URL('../../', import.meta.url).pathname;
const pub = path.join(root, 'public');
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.png': 'image/png', '.onnx': 'application/octet-stream', '.html': 'text/html', '.json': 'application/json' };
const page = `<!doctype html><meta charset=utf-8><script type="importmap">{"imports":{"onnxruntime-web":"/ort.wasm.min.mjs"}}</script><script type="module" src="/bundle.js"></script><body>e2e`;
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') { res.setHeader('content-type', 'text/html'); return res.end(page); }
  const candidates = [path.join(assets, u), path.join(pub, u)];
  const f = candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
  if (!f) { res.statusCode = 404; return res.end('nf'); }
  res.setHeader('content-type', types[path.extname(f)] ?? 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
}).listen(0);
const port = server.address().port;
const out = { };
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${path.join(assets, 'hum.wav')}`, '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ permissions: ['microphone'] });
const p = await ctx.newPage();
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
await p.goto(`http://localhost:${port}/`);
await p.waitForFunction(() => window.E2E);

out.audio = await p.evaluate(() => window.E2E.audio(6));
const ref = JSON.parse(fs.readFileSync(path.join(assets, 'ref_band.json'), 'utf8'));
const diffs = out.audio.meanPerBand.map((v, i) => Math.abs(v - ref[i]));
out.audio.bandDiff = { max: Math.max(...diffs), mean: diffs.reduce((a, b) => a + b, 0) / diffs.length };
delete out.audio.meanPerBand;

out.yolo = {};
const yref = JSON.parse(fs.readFileSync(path.join(assets, 'yolo_ref.json'), 'utf8'));
for (const n of Object.keys(yref)) {
  const r = await p.evaluate((u) => window.E2E.yolo(u), `/img_${n}.png`);
  out.yolo[n] = { status: r.status, error: r.error, browserBestScore: r.boxes[0]?.score ?? null, browserBest: r.boxes[0]?.label ?? null, pythonMax: yref[n].max, pythonCls: yref[n].cls, boxes: r.boxes.length, steadyMs: Math.round(r.steadyMs), box: r.boxes[0] ? [r.boxes[0].x, r.boxes[0].y, r.boxes[0].width, r.boxes[0].height].map(Math.round) : null };
}
// Missing-model behaviour in a real browser (Vite-like HTML fallback is simulated by 404 here)
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close();
