import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const clips = new URL('../public/data/clips/', import.meta.url), library = JSON.parse(readFileSync(new URL('../public/data/library.json', import.meta.url), 'utf8')) as { cases: { clip: string; at: number; wrong: boolean }[]; clips: { id: string }[] };
const outside = new WeakMap<Page, string[]>();

/** Every page must work without another server, a microphone, a camera or any attached device. */
test.beforeEach(async ({ page }) => {
  const list: string[] = []; outside.set(page, list);
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4317') && !/^(data|blob):/.test(r.url())) list.push(r.url()); }); page.on('pageerror', (e) => list.push(e.message));
  await page.addInitScript(() => {
    const w = window as unknown as { asked: string[] }; w.asked = [];
    for (const name of ['bluetooth', 'serial', 'usb', 'hid', 'mediaDevices']) Object.defineProperty(navigator, name, { configurable: true, get() { w.asked.push(name); return undefined; } });
  });
});
test.afterEach(async ({ page }) => {
  expect(outside.get(page)).toEqual([]); expect(await page.evaluate(() => (window as unknown as { asked?: string[] }).asked ?? [])).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
const slider = (page: Page) => page.getByRole('slider', { name: 'Time in the recording' });

test('the moment, by button: question, electrode, what happened next', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Whose heartbeat is on that screen?' })).toBeVisible();
  // Before the answer, no value from the electrode is anywhere on the page.
  await expect(page.locator('.sentence .b, .sentence .blue').first()).toHaveCSS('opacity', '0');
  await page.getByRole('button', { name: 'The baby’s', exact: true }).click();
  await expect(page.getByText('You said the baby’s. So did the screen.')).toBeVisible();
  await expect(page.locator('.sentence')).toContainText('76 beats apart'); await expect(slider(page)).toHaveAttribute('aria-valuetext', /^1:59:20\. Monitor 137\. Baby’s electrode 61\. Mother’s pulse 127\. Simulated alarm silent\. Software: likely not the baby, answered 18 seconds later\.$/);
  await page.getByRole('button', { name: 'Play what happened next' }).click();
  await expect(page.getByText('The lines run together. The screen shows the baby.')).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click(); const at = Number(await slider(page).inputValue());
  await page.getByRole('button', { name: 'On 1 s' }).click(); await expect(slider(page)).toHaveValue(String(at + 1));
  await page.getByRole('link', { name: 'Go through this birth' }).click(); await expect(page.getByText(/^Moment 1 of/)).toBeVisible();
});

test('the moment, by hand: pull the line out, or let go too early', async ({ page }) => {
  await page.goto('/'); const grip = page.getByRole('button', { name: 'Pull out the baby’s line' }), box = (await grip.boundingBox())!, x = box.x + box.width / 2, y = box.y + 20;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 30, { steps: 5 }); await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Someone else’s' })).toBeVisible(); await expect(page.locator('.time')).toBeDisabled();
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 170, { steps: 12 }); await page.mouse.up();
  await expect(page.locator('.sentence')).toContainText('76 beats apart'); await expect(page.getByRole('button', { name: 'Play what happened next' })).toBeVisible();
});

test('the moment, by keyboard alone', async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('button', { name: 'Just show me' })).toBeVisible();
  for (let i = 0; i < 12 && (await page.evaluate(() => document.activeElement?.textContent)) !== 'Just show me'; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); await expect(page.getByRole('button', { name: 'Play what happened next' })).toBeFocused();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur()); await page.keyboard.press('ArrowRight'); await expect(slider(page)).toHaveValue('7161'); await page.keyboard.press('Shift+ArrowLeft'); await expect(slider(page)).toHaveValue('7151');
  await page.keyboard.press(' '); await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible(); await page.keyboard.press(' '); await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('every case tells the truth about its second', async ({ page }) => {
  for (const [i, c] of library.cases.entries()) {
    await page.goto(`/#moment?case=${i + 1}`); await page.getByRole('button', { name: c.wrong ? 'Someone else’s' : 'The baby’s', exact: true }).click();
    await expect(page.getByText(/^You were right/)).toBeVisible(); await expect(page.locator('.sentence')).toContainText(c.wrong ? 'beats apart' : 'The electrode agrees');
    await expect(page.locator('.track').last()).toContainText(/likely not the baby|possibly not|can’t tell|no mix-up found|slow/i);
  }
});

test('review: decide on a moment, then the electrode answers, then save', async ({ page, isMobile }) => {
  await page.goto('/#review'); await expect(page.getByText(/^22 hours of recording read in \d+ seconds?, on this computer/)).toBeVisible();
  await expect(page.locator('.births tbody tr')).toHaveCount(library.clips.length);
  await page.goto('/#review?birth=DopMHRTrain0157&at=7160'); await expect(page.getByText(/Whose heartbeat was on the screen\?/)).toBeVisible();
  await expect(page.locator('.column .blue')).toBeHidden(); await expect(slider(page)).not.toHaveAttribute('aria-valuetext', /electrode/);
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(page.getByText(/^You decided: the mother’s\. The electrode says \d+, the screen said \d+\. The screen was not showing the baby\.$/)).toBeVisible(); await expect(page.locator('.column .blue')).toBeVisible();
  if (!isMobile) { await page.keyboard.press('n'); await expect(page.getByText(/^Moment 8 of/)).toBeVisible(); await page.keyboard.press('u'); await expect(page.getByText(/^You decided: unclear/)).toBeVisible(); }
  const saved = page.waitForEvent('download'); await page.getByRole('button', { name: 'Save as a table' }).click();
  const table = readFileSync((await (await saved).path())!, 'utf8'); expect(table.split('\n')[0]).toContain('reviewer'); expect(table).toMatch(/,136,\d+,\d+,likely not the baby,mother,/);
});

test('own file: a real recording, a table, and files that do not work', async ({ page }) => {
  await page.goto('/#review'); const input = page.locator('#files'), clip = readdirSync(clips).find((f) => f.includes('0193'))!;
  const rows = 'belt,mother\n' + '140,80\n'.repeat(4 * 700);
  await input.setInputFiles([{ name: clip, mimeType: '', buffer: readFileSync(new URL(clip, clips)) }, { name: 'mine.csv', mimeType: 'text/csv', buffer: Buffer.from(rows) }, { name: 'broken.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') }, { name: 'empty.fhrm', mimeType: '', buffer: Buffer.alloc(0) }]);
  await expect(page.getByRole('alert').getByText('broken.csv')).toBeVisible(); await expect(page.getByRole('alert').getByText('empty.fhrm')).toBeVisible();
  await expect(page.getByText(/recording read in \d+ seconds?, on this computer/)).toBeVisible(); await expect(page.locator('.births tbody tr')).toHaveCount(2);
  await page.getByRole('link', { name: 'mine' }).click(); await expect(page.getByText('In this birth the software found no stretch')).toBeVisible();
});

test('evidence: the numbers on the page are the stored ones', async ({ page }) => {
  await page.goto('/#evidence'); await expect(page.getByRole('heading', { level: 1 })).toContainText('58% of the wrong seconds'); await expect(page.getByRole('heading', { level: 1 })).toContainText('31%');
  await page.getByRole('link', { name: 'Here it misses a mix-up' }).click(); await expect(page.getByRole('heading', { name: 'Whose heartbeat is on that screen?' })).toBeVisible();
});

test('a failed load says so and can be tried again', async ({ page }) => {
  await page.route('**/data/library.json', (r) => r.abort()); await page.goto('/'); await expect(page.getByRole('heading', { name: 'This page did not load.' })).toBeVisible();
  await page.unroute('**/data/library.json'); await page.getByRole('button', { name: 'Try again' }).click(); await expect(page.getByRole('heading', { name: 'Whose heartbeat is on that screen?' })).toBeVisible();
});

test('reduced motion and a 320 pixel screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 320, height: 640 });
  for (const hash of ['', '#review', '#review?birth=DopMHRTrain0157', '#evidence']) { await page.goto(`/${hash}`); await expect(page.locator('main h1').first()).toBeVisible(); await page.waitForTimeout(300); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); }
  await page.goto('/'); await page.getByRole('button', { name: 'Just show me' }).click(); await expect(page.getByRole('button', { name: 'Play what happened next' })).toBeVisible({ timeout: 1500 });
});
