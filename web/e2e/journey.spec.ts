import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const clips = new URL('../public/data/clips/', import.meta.url);

/** Every page must work without another server, a microphone, a camera or any attached device. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { asked: string[] }; w.asked = [];
    for (const name of ['bluetooth', 'serial', 'usb', 'hid', 'mediaDevices']) {
      Object.defineProperty(navigator, name, { configurable: true, get() { w.asked.push(name); return undefined; } });
    }
  });
});

test('guided tour: answer, reveal, compare, finish', async ({ page }) => {
  const outside: string[] = [], errors: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4317') && !r.url().startsWith('data:')) outside.push(r.url()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  const rounds = (JSON.parse(readFileSync(new URL('../public/data/library.json', import.meta.url), 'utf8')) as { tour: unknown[] }).tour.length;
  for (let i = 0; i < rounds; i++) {
    await page.getByRole('button', { name: i % 2 ? 'No, not the baby' : 'Yes, the baby' }).click();
    await expect(page.getByText('The electrode on the baby’s head')).toBeVisible();
    await expect(page.getByText(/^(You: )(Right|Wrong)\.$/)).toBeVisible();
    await expect(page.locator('.state')).toHaveText(/Likely not the baby|Can’t tell|No mix-up found|Slow rate/);
    await expect(page.getByText(/This model, 18 seconds later/)).toBeVisible();
    if (i < rounds - 1) await page.getByRole('button', { name: 'Next recording' }).click();
  }
  await expect(page.getByText(new RegExp(`After ${rounds}: you \\d right`))).toBeVisible();
  await page.getByRole('button', { name: 'Keep playing with random moments' }).click();
  await expect(page.getByRole('button', { name: 'Can’t tell' })).toBeEnabled();
  expect(outside).toEqual([]); expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual([]);
});

test('a slow number always gets the slow-rate answer', async ({ page }) => {
  await page.goto('/');
  for (let i = 0; i < 12; i++) {
    const shown = Number(await page.locator('.monitor .rate').textContent());
    await page.getByRole('button', { name: 'Can’t tell' }).click();
    const says = await page.locator('.state').textContent();
    if (shown < 110) expect(says).toContain('Slow rate');
    await page.getByRole('button', { name: /Next recording|Keep playing|Another random moment/ }).click();
    await expect(page.getByRole('button', { name: 'Can’t tell' })).toBeEnabled();
  }
});

test('replay: play, unplug her sensor, show the electrode', async ({ page }) => {
  await page.goto('/#ward');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const time = page.locator('.time'), before = await time.textContent();
  await expect(time).not.toHaveText(before!);
  await page.getByRole('button', { name: 'Unplug the mother’s sensor' }).click();
  // The pointer still rests on the button. Its text must stay readable.
  await expect(page.getByRole('button', { name: 'Plug her sensor back in' })).toHaveCSS('background-color', 'rgb(255, 176, 0)');
  await page.getByRole('combobox', { name: 'Speed' }).selectOption('30');
  await expect(page.locator('.says')).toContainText(/No pulse from the mother|Likely not the baby|Slow rate|No reading/, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Show the electrode on the baby' }).click();
  await expect(page.getByRole('button', { name: 'Show the electrode on the baby' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Pause' }).click();
});

test('replay: no slow second is dismissed, also when the number has changed since', async ({ page }) => {
  await page.goto('/#ward');
  await expect(page.locator('.review h2')).toContainText(/to look at again|was flagged/);
  const seen = await page.evaluate(() => {
    const slider = document.querySelector<HTMLInputElement>('input[type=range]')!, rate = document.querySelector('.rate')!, says = document.querySelector('.says')!;
    const numbers: number[] = [], out: { shown: number; then: number; text: string }[] = [];
    for (let s = 0; s <= Number(slider.max); s++) {
      slider.value = String(s); slider.dispatchEvent(new Event('input'));
      numbers.push(Number(rate.textContent) || 0); out.push({ shown: numbers[s], then: numbers[s - 18] ?? 0, text: says.textContent ?? '' });
    }
    return out;
  });
  expect(seen.length).toBeGreaterThan(600);
  // Each number is checked on its own second and on the one the answer is about.
  expect(seen.filter((x) => x.shown > 0 && x.shown < 110 && !/^(Slow rate|Listening|No answer yet)/.test(x.text))).toEqual([]);
  expect(seen.filter((x) => x.text.startsWith('Likely not the baby') && x.then > 0 && x.then < 105)).toEqual([]);
});

test('replay: a listed moment opens on the flag it was listed for', async ({ page }) => {
  await page.goto('/#ward');
  await expect(page.locator('.review h2')).toContainText(/to look at again/);
  const moments = page.locator('.review button'), n = await moments.count();
  for (let i = 0; i < n; i++) { await moments.nth(i).click(); await expect(page.locator('.says')).toContainText(/Likely not the baby|Slow rate\. Baby or mother/); }
});

test('replay: plugging her sensor back in does not rewrite what was said', async ({ page }) => {
  await page.goto('/#ward');
  const ready = () => expect(page.locator('.review h2')).toContainText(/to look at again|was flagged/), says = page.locator('.says');
  const go = (s: number) => page.locator('input[type=range]').evaluate((e, v) => { (e as HTMLInputElement).value = String(v); e.dispatchEvent(new Event('input')); }, s);
  // A calm birth, in which the model does not flag anything around the unplugging.
  await ready(); await page.getByLabel('Recording', { exact: true }).selectOption({ index: 3 });
  await expect(page.locator('input[type=range]')).not.toHaveAttribute('max', '1484'); await ready(); await go(2240);
  await page.getByRole('button', { name: 'Unplug the mother’s sensor' }).click(); await ready();
  const heard: (string | null)[] = [];
  for (let s = 2240; s < 2540; s += 20) { await go(s); heard.push(await says.textContent()); }
  expect(heard.join()).toContain('finger clip');
  await go(2540); await page.getByRole('button', { name: 'Plug her sensor back in' }).click(); await ready();
  for (let s = 2240, i = 0; s < 2540; s += 20, i++) { await go(s); expect(await says.textContent()).toBe(heard[i]); }
});

test('moving on while a page is loading, and the skip link', async ({ page }) => {
  let release = () => {}; const held = new Promise<void>((r) => { release = r; });
  await page.route('**/data/model.bin', async (r) => { await held; await r.continue(); });
  await page.goto('/#play'); await page.getByRole('link', { name: 'Watch a birth' }).click(); release();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A real birth, with the model reading along');
  await page.waitForTimeout(500); await expect(page.locator('.ask')).toHaveCount(0);
  await page.locator('.skip').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#view')).toBeFocused(); expect(page.url()).toContain('#ward');
});

test('a recording that fails to load is explained and can be tried again', async ({ page }) => {
  let broken = true;
  await page.route('**/data/clips/*', (r) => (broken ? r.fulfill({ status: 404, body: '' }) : r.continue()));
  for (const hash of ['play', 'ward']) { await page.goto(`/#${hash}`); await expect(page.getByRole('alert')).toContainText('Could not load'); }
  broken = false; await page.getByRole('link', { name: 'Your turn' }).click();
  await expect(page.getByRole('button', { name: 'Yes, the baby' })).toBeVisible();
});

test('a connection that drops between two questions can be tried again without reloading', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Yes, the baby' }).click();
  const next = page.getByRole('button', { name: 'Next recording' }); await next.waitFor();
  await page.route('**/data/clips/*', (r) => r.abort()); await next.click();
  await expect(page.getByRole('alert')).toHaveText('Could not load the recording. Check your connection and try again.'); await expect(next).toBeEnabled();
  await page.unroute('**/data/clips/*'); await next.click();
  await expect(page.getByRole('button', { name: 'Yes, the baby' })).toBeEnabled(); await page.getByRole('button', { name: 'Yes, the baby' }).click();
  await expect(page.locator('.next')).toContainText('2 of 5');
});

test('own file: a real recording works, a wrong file is explained and can be replaced', async ({ page }) => {
  await page.goto('/#file');
  const input = page.getByLabel('Recording');
  await input.setInputFiles({ name: 'holiday.fhrm', mimeType: 'application/octet-stream', buffer: Buffer.from('this is not a recording') });
  await expect(page.locator('.warn')).toContainText(/too short|layout|not a readable/);
  await input.setInputFiles({ name: 'empty.fhrm', mimeType: 'application/octet-stream', buffer: Buffer.alloc(4 + 8 * 4 * 1200) });
  await expect(page.locator('.warn')).toContainText('no belt signal');
  const name = readdirSync(clips)[0];
  await input.setInputFiles({ name, mimeType: 'application/octet-stream', buffer: readFileSync(new URL(name, clips)) });
  await expect(page.getByText(/with a number from the belt\. Likely not the baby for about/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('the page cannot send a recording anywhere else', async ({ page }) => {
  await page.goto('/#file');
  const blocked = await page.evaluate(async () => { try { await fetch('https://example.com/', { method: 'POST', body: 'x' }); return false; } catch { return true; } });
  expect(blocked).toBe(true);
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', /connect-src 'self'/);
});

test('results page shows the limits next to the numbers', async ({ page }) => {
  await page.goto('/#proof');
  await expect(page.getByRole('heading', { name: 'What this does not show' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/\d+% of the wrong seconds/);
});

test('every page works by keyboard and says it is not a medical device', async ({ page }) => {
  for (const hash of ['play', 'ward', 'proof', 'file']) {
    await page.goto(`/#${hash}`);
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.getByText('Not a medical device')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  await page.goto('/#play');
  await page.getByRole('button', { name: 'Yes, the baby' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Next recording' })).toBeFocused();
});

test('a missing file is explained, not a blank page', async ({ page }) => {
  await page.route('**/data/model.bin', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Reload the page to try again');
});
