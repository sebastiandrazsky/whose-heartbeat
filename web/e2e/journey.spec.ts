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
    if (i < rounds - 1) await page.getByRole('button', { name: 'Next recording' }).click();
  }
  await expect(page.getByText(new RegExp(`After ${rounds}: you \\d right`))).toBeVisible();
  await page.getByRole('button', { name: 'Keep playing with random moments' }).click();
  await expect(page.getByRole('button', { name: 'Can’t tell' })).toBeEnabled();
  expect(outside).toEqual([]); expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual([]);
});

test('a slow number is never called “not the baby”', async ({ page }) => {
  await page.goto('/');
  for (let i = 0; i < 12; i++) {
    const shown = Number(await page.locator('.monitor .rate').textContent());
    await page.getByRole('button', { name: 'Can’t tell' }).click();
    const says = await page.locator('.state').textContent();
    if (shown < 110) expect(says).not.toContain('not the baby');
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
  await page.getByRole('combobox', { name: 'Speed' }).selectOption('30');
  await expect(page.locator('.says')).toContainText(/No pulse from the mother|Likely not the baby|Slow rate|No reading/, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Show the electrode on the baby' }).click();
  await expect(page.getByRole('button', { name: 'Show the electrode on the baby' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Pause' }).click();
});

test('own file: a real recording works, a wrong file is explained and can be replaced', async ({ page }) => {
  await page.goto('/#file');
  const input = page.getByLabel('Recording');
  await input.setInputFiles({ name: 'holiday.fhrm', mimeType: 'application/octet-stream', buffer: Buffer.from('this is not a recording') });
  await expect(page.locator('.warn')).toContainText(/too short|layout|not a readable/);
  const name = readdirSync(clips)[0];
  await input.setInputFiles({ name, mimeType: 'application/octet-stream', buffer: readFileSync(new URL(name, clips)) });
  await expect(page.getByText(/minutes\. Likely not the baby for about/)).toBeVisible();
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
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/\d+% of the wrong readings/);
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
