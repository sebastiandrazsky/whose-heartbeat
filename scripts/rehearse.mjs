#!/usr/bin/env node
// Plays the path a judge would take, from a clean copy of the committed code, and writes down what the screen said.
//   node scripts/rehearse.mjs [--times 3] [--out rehearsal.json]
// Run 1 starts cold: fresh clone, fresh install, fresh build, new browser. A last run loses the server halfway and must recover.
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2);
const option = (name, other) => { const i = args.indexOf(name); return i < 0 ? other : args[i + 1]; };
const times = Number(option('--times', 3)), PORT = 4329, KINDS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const need = (ok, why) => { if (!ok) throw new Error(why); };
const seconds = (t) => +((Date.now() - t) / 1000).toFixed(1);

function step(command, argv, cwd) {
  const p = spawnSync(command, argv, { cwd, encoding: 'utf8', maxBuffer: 1e9 });
  need(p.status === 0, `${command} ${argv.join(' ')} ended with ${p.status}: ${(p.stderr || p.stdout || '').slice(-800)}`);
}
/** A plain file server under a sub-folder, like GitHub Pages. */
function serve(folder) {
  const sockets = new Set(), server = createServer((q, a) => {
    const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^\/whose-heartbeat\//, ''), file = join(folder, path || 'index.html');
    if (!q.url.startsWith('/whose-heartbeat/') || !file.startsWith(folder) || !existsSync(file)) { a.writeHead(404).end(); return; }
    a.writeHead(200, { 'content-type': KINDS[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(file));
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  return new Promise((done) => server.listen(PORT, '127.0.0.1', () => done({ stop: () => new Promise((r) => { sockets.forEach((s) => s.destroy()); server.close(r); }) })));
}

async function journey(chromium, dist, breakIt) {
  const t = Date.now(), seen = {}, errors = [], outside = [];
  let server = await serve(dist);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }), page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  page.setDefaultTimeout(90_000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('request', (r) => { if (!r.url().startsWith(`http://127.0.0.1:${PORT}/`) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  const press = (name) => page.getByRole('button', { name, exact: true }).click(), text = async (s) => (await page.locator(s).first().innerText()).replace(/\s+/g, ' ').trim();
  try {
    await page.goto(`http://127.0.0.1:${PORT}/whose-heartbeat/`); seen.opening = await text('h1'); seen.first_question_after_s = seconds(t);
    seen.tour = [];
    for (let i = 0; ; i++) {
      if (breakIt && i === 1) {
        // The server goes away before the next recording is loaded.
        await server.stop(); await press('Yes, the baby'); await page.locator('.after').waitFor(); await press('Next recording');
        seen.while_down = await text('[role=alert]'); need(/Could not load/.test(seen.while_down), 'a lost server is not explained');
        server = await serve(dist); await page.getByRole('link', { name: 'Does it work?' }).click(); await page.locator('.pair').waitFor(); await page.getByRole('link', { name: 'Your turn' }).click();
        await page.getByRole('button', { name: 'Yes, the baby' }).waitFor(); seen.recovered = true; breakIt = false; i = -1; seen.tour = []; continue;
      }
      await press('Yes, the baby'); await page.locator('.after').waitFor();
      seen.tour.push((await page.locator('.after > div').allInnerTexts()).map((x) => x.split('\n').filter(Boolean).slice(1).join(' ')));
      const more = page.getByRole('button', { name: 'Next recording' });
      if (!(await more.count())) break;
      await more.click(); await page.getByRole('button', { name: 'Yes, the baby' }).and(page.locator(':enabled')).waitFor();
    }
    seen.score = await text('.next p'); need(/^After \d+: you/.test(seen.score), 'the tour gives no score');
    await page.getByRole('link', { name: 'Watch a birth' }).click(); await page.locator('.review h2').filter({ hasText: /look at again|was flagged/ }).waitFor();
    seen.replay = await text('.review h2'); await press('Play'); await press('Unplug the mother’s sensor');
    await page.getByRole('combobox', { name: 'Speed' }).selectOption('30'); await page.locator('.says').filter({ hasText: /No pulse from the mother|Likely not the baby|Slow rate/ }).waitFor();
    seen.unplugged = await text('.says');
    await page.getByRole('link', { name: 'Does it work?' }).click(); await page.locator('.pair').waitFor(); seen.results = await text('h1');
    need(!errors.length, `errors on the page: ${errors}`); need(!outside.length, `asked another server: ${outside}`);
    return { ok: true, seconds: seconds(t), ...seen };
  } catch (e) { return { ok: false, seconds: seconds(t), why: e.message.replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 3).join(' '), ...seen }; } finally { await browser.close(); await server.stop(); }
}

const began = Date.now(), copy = join(mkdtempSync(join(tmpdir(), 'rehearsal-')), 'whose-heartbeat');
step('git', ['clone', '-q', ROOT, copy], ROOT); step('npm', ['ci', '--no-audit', '--no-fund'], join(copy, 'web')); step('npm', ['run', 'build'], join(copy, 'web'));
const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: copy, encoding: 'utf8' }).stdout.trim(), cold = seconds(began);
console.log(`revision ${revision.slice(0, 7)}, installed and built from nothing in ${cold} s`);
const { chromium } = createRequire(join(copy, 'web/package.json'))('@playwright/test'), runs = [];
for (let i = 1; i <= times + 1; i++) {
  const lost = i > times, r = await journey(chromium, join(copy, 'web/dist'), lost); runs.push({ run: i, kind: lost ? 'server lost and restarted' : i === 1 ? 'cold start' : 'repeat', ...r });
  console.log(`${r.ok ? 'ok    ' : 'FAILED'} run ${i} (${runs.at(-1).kind}) in ${r.seconds} s${r.ok ? '' : `: ${r.why}`}`);
}
const same = new Set(runs.filter((r) => r.ok).map((r) => JSON.stringify([r.tour, r.score, r.results]))).size === 1;
console.log(same ? 'every run said the same' : 'FAILED the runs did not all say the same');
const failed = runs.filter((r) => !r.ok).length + (same ? 0 : 1);
if (option('--out')) writeFileSync(option('--out'), `${JSON.stringify({ revision, cold_start_s: cold, input: 'recorded births (real data), replayed', runs, failed }, null, 1)}\n`);
process.exit(failed ? 1 : 0);
