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
  await expect(page.getByText('You said the baby’s, and so did the monitor. The belt had most likely picked up the mother instead.')).toBeVisible();
  await expect(page.locator('.sentence')).toContainText(/76( beats)? below the monitor/); await expect(slider(page)).toHaveAttribute('aria-valuetext', /^1:59:20\. Monitor 137\. Baby’s electrode 61\. Mother’s pulse 127\. Simulated alarm not ringing\. Software: likely not the baby, answered 18 seconds later\.$/);
  await expect(page.getByRole('heading', { name: 'The mix-up lasted about 31 seconds.' })).toBeVisible(); await expect(page.getByText('3 seconds in which the simulated alarm rang')).toBeVisible(); await expect(page.getByText('29 seconds flagged by the software, 2 more unsure')).toBeVisible(); await expect(page.locator('.ticks').first().locator('.look')).toHaveCount(3); await expect(page.locator('.ticks').last().locator('.look')).toHaveCount(29); await page.getByText('How this was counted').click(); await expect(page.getByText('At this second her sensor gave no new number, and the last one was 10 beats away.')).toBeVisible();
  await page.getByRole('button', { name: 'Play what happened next' }).click();
  await expect(page.getByText('Black is the monitor, blue the baby, dotted the mother’s pulse.')).toBeVisible();
  // A pause keeps what comes later hidden: the line of the screen does not grow.
  await page.getByRole('button', { name: 'Pause' }).click(); const at = Number(await slider(page).inputValue()), drawn = await page.locator('.art .screen').first().getAttribute('d'); expect(drawn!.length).toBeGreaterThan(20);
  await page.getByRole('button', { name: 'On 1 s' }).click(); await expect(slider(page)).toHaveValue(String(at + 1));
  // The answer given here stands in the record of the birth, and the review goes on with another moment.
  await page.getByRole('button', { name: 'See the whole recording' }).click(); await expect(page.getByText('That was one minute. The birth was recorded for 129. In 7 of these 26 blocks the software doubts the number on the screen.')).toBeVisible(); await expect(page.locator('.stage .five.look')).toHaveCount(7);
  await page.getByRole('button', { name: 'Back to the minute' }).click(); await expect(page.locator('.sentence')).toContainText('61'); await page.getByRole('button', { name: 'See the whole recording' }).click(); await page.locator('.bar').getByRole('link', { name: 'Go through this birth' }).click(); await expect(page.getByText('Your answer from the first page is in the record.')).toBeVisible(); await expect(page.locator('.sheet tbody tr').filter({ hasText: '1:59:01' })).toContainText('the baby’s'); await expect(page.getByText(/^You decided 1 of/)).toBeVisible();
});

test('the moment, by keyboard alone', async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('button', { name: 'Just show me' })).toBeVisible();
  for (let i = 0; i < 12 && (await page.evaluate(() => document.activeElement?.textContent)) !== 'Just show me'; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); await expect(page.getByRole('button', { name: 'See the whole recording' })).toBeFocused(); await page.keyboard.press('Enter'); await expect(page.locator('.bar').getByRole('link', { name: 'Go through this birth' })).toBeFocused(); await page.keyboard.press('ArrowRight'); await page.getByRole('button', { name: 'Back to the minute' }).press('Enter'); await expect(page.getByRole('button', { name: 'See the whole recording' })).toBeFocused();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur()); await page.keyboard.press('ArrowRight'); await expect(slider(page)).toHaveValue('7161'); await page.keyboard.press('Shift+ArrowLeft'); await expect(slider(page)).toHaveValue('7151');
  await page.keyboard.press(' '); await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible(); await page.keyboard.press(' '); await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

/** Words of the chart that overlap each other or leave the screen. */
const collisions = (page: Page) => page.evaluate(() => {
  const r = [...document.querySelectorAll('.sentence .aside, .sentence .n, .sentence .phrase, .track')].filter((e) => getComputedStyle(e).opacity !== '0' && e.textContent !== ',').map((e) => { const b = e.getBoundingClientRect(), cut = e.matches('.n') ? 0.22 : e.matches('.phrase') ? 0.2 : 0.12; return { t: e.textContent, x: b.left, r: b.right, y: b.top + b.height * cut, b: b.bottom - b.height * cut }; });
  return [...r.filter((e) => e.r > innerWidth).map((e) => `${e.t} | the edge`), ...r.flatMap((p, i) => r.slice(i + 1).filter((q) => p.x < q.r && q.x < p.r && p.y < q.b && q.y < p.b).map((q) => `${p.t} | ${q.t}`))];
});

test('every case tells the truth about its second, and no words overlap', async ({ page, isMobile }) => {
  for (const [i, c] of library.cases.entries()) {
    await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 850 }); await page.goto(`/#moment?case=${i + 1}`); await page.getByRole('button', { name: c.wrong ? 'The mother’s' : 'The baby’s', exact: true }).click();
    await expect(page.getByText(/^(You were right|It was not the baby’s, but)/)).toBeVisible(); await expect(page.locator('.sentence')).toContainText(c.wrong ? / (below|above) the monitor/ : /lectrode agrees/);
    await expect(page.locator('.track').last()).toContainText(/likely not the baby|possibly not|can’t tell|no mix-up found|low number/i);
    // A hollow number means one thing: the electrode shows another heart.
    await expect(page.locator('.sentence .n').first()).toHaveClass(c.wrong ? /hollow/ : /^n$/);
    // The small lines and the rows below never run into each other.
    for (const [width, height] of isMobile ? [[390, 844], [360, 740], [320, 640]] : [[1440, 900], [1280, 720], [1024, 700]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(420); expect.soft(await collisions(page), `${c.clip} at ${width} by ${height}`).toEqual([]); }
  }
});

test('the numbers beside the chart never cover each other', async ({ page, isMobile }) => {
  await page.goto(`/#moment?case=${isMobile ? 3 : 1}&shown=1`); await page.getByRole('button', { name: 'Play what happened next' }).click(); await page.getByRole('button', { name: 'Pause' }).click();
  expect(await page.evaluate(() => {
    const s = document.querySelector<HTMLInputElement>('input.time')!, bad: string[] = [];
    for (let t = Number(s.min); t <= Number(s.max); t++) {
      s.value = String(t); s.dispatchEvent(new Event('input', { bubbles: true }));
      const boxes = [...document.querySelectorAll<HTMLElement>('.column .reading')].filter((e) => !e.hidden).map((e) => { const r = [...e.children].filter((c) => c.textContent).map((c) => c.getBoundingClientRect()); return { t: e.textContent, a: Math.min(...r.map((q) => q.top)), b: Math.max(...r.map((q) => q.bottom)) }; }).sort((p, q) => p.a - q.a);
      boxes.slice(1).forEach((q, k) => { if (q.a - boxes[k].b < -6) bad.push(`${t}: ${boxes[k].t} | ${q.t}`); });
    }
    return bad;
  })).toEqual([]);
});

test('review: decide on a moment, then the electrode answers, then save', async ({ page, isMobile }) => {
  await page.goto('/#review'); await expect(page.getByText(/^22 hours of recording read in \d+ seconds?, on this computer/)).toBeVisible();
  await expect(page.locator('.births tbody tr')).toHaveCount(library.clips.length);
  await page.goto('/#review?birth=DopMHRTrain0157&at=7160'); await expect(page.getByText(/Whose heartbeat was on the screen\?/)).toBeVisible();
  // Neither the chart, the table nor the spoken text gives the answer away before the decision.
  const row = page.locator('.sheet tr[aria-current]'); await expect(page.locator('.column')).not.toContainText('61'); await expect(slider(page)).not.toHaveAttribute('aria-valuetext', /electrode/); await expect(row).toContainText('after you decide'); await expect(row).not.toContainText('likely');
  // Enter and Space never answer the question by accident.
  await page.locator('body').press('Enter'); await expect(page.getByText(/Whose heartbeat was on the screen\?/)).toBeVisible();
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(page.getByText(/^You decided: the mother’s\. The electrode says: not the baby, in (all )?\d+( of the \d+)? seconds it could check\. The baby’s heart was slow, around \d+\.$/)).toBeVisible(); await expect(page.locator('.column')).toContainText('61'); await expect(page.getByText(/^In one stretch the baby’s heart was slow while the screen showed a normal number: \d+\sseconds at 1:59:01/)).toBeVisible();
  // A decision can be changed, but the first answer stays.
  await page.getByRole('button', { name: 'Change', exact: true }).click(); await page.getByRole('button', { name: /^Neither/ }).click(); await expect(row).toContainText('neither, at first the mother’s'); await page.getByRole('button', { name: 'Change', exact: true }).click(); await page.getByRole('button', { name: /^The mother’s/ }).click(); await expect(row).toContainText('the mother’s, changed and changed back');
  // The record stays as wide as the page, from a small laptop down to a tablet.
  if (!isMobile) for (const width of [1200, 1179, 800, 1280]) { await page.setViewportSize({ width, height: 760 }); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); }
  // A reload keeps the review.
  await page.getByLabel('Case number').fill('17/B'); await page.getByLabel('Remarks').fill('Belt moved, "see" note'); await page.reload(); await expect(page.getByLabel('Case number')).toHaveValue('17/B'); await expect(page.locator('.sheet tr[aria-current]')).toContainText('the mother’s');
  if (!isMobile) {
    // While the record is being read, a key does not decide on a chart nobody sees.
    await page.keyboard.press('n'); await page.getByLabel('Remarks').scrollIntoViewIfNeeded(); await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.locator('body').press('m'); await expect(row).toContainText('after you decide'); await expect(page.locator('.instrument')).toBeInViewport(); await page.keyboard.press('p');
    await page.keyboard.press('n'); await expect(page.getByText(/^Moment 8 of/)).toBeVisible(); await expect(page.getByText(/Whose heartbeat was on the screen\?/)).toBeVisible(); await page.keyboard.press('u'); await expect(page.getByText(/^You decided: can’t tell/)).toBeVisible(); }
  const saved = page.waitForEvent('download'); await page.getByRole('button', { name: 'Save as a table' }).click();
  const table = readFileSync((await (await saved).path())!, 'utf8'); expect(table.split('\n')[0]).toContain('reviewed_by'); expect(table).toContain('17/B'); expect(table).toContain('"Belt moved, ""see"" note"'); expect(table).toMatch(/likely not the baby,mother,/);
});

test('the sheet of births: a click on a line opens the birth at that minute', async ({ page }) => {
  await page.goto('/#review'); await expect(page.locator('.births .inked')).toHaveCount(library.clips.length); const row = page.locator('.sheet-row').first(), box = (await row.boundingBox())!;
  await row.click({ position: { x: box.width * 0.9, y: 20 } }); await expect(page).toHaveURL(/#review\?birth=.*&at=\d+/); await expect(slider(page)).toHaveValue(new URL(page.url()).hash.match(/at=(\d+)/)![1]!);
});

test('a recording that does not load can be tried again, and is not counted', async ({ page }) => {
  const last = library.clips.at(-1)!.id; await page.route(`**/clips/${last}*`, (r) => r.abort()); await page.goto('/#review'); await expect(page.getByText('Not read')).toBeVisible(); await expect(page.getByText(/^(18|19|20|21) hours of recording read in/)).toBeVisible();
  await page.unroute(`**/clips/${last}*`); await page.getByRole('button', { name: 'Try again' }).click(); await expect(page.getByText('Not read')).toBeHidden(); await expect(page.locator('.births .inked')).toHaveCount(library.clips.length); await expect(page.getByText('22 hours of recording read, on this computer.')).toBeVisible();
});

test('a connection that is gone for a while leaves nothing hanging', async ({ page, isMobile }) => {
  test.skip(isMobile); await page.goto('/'); await expect(page.getByRole('button', { name: 'The baby’s', exact: true })).toBeVisible(); await page.route(/worker|clips/, (r) => r.abort()); await page.getByRole('link', { name: 'Review a birth' }).click();
  await expect(page.getByText('Not read').first()).toBeVisible(); await page.waitForTimeout(1500); await page.unroute(/worker|clips/);
  for (let i = 0; i < 40 && (await page.getByRole('button', { name: 'Try again' }).count()); i++) { await page.getByRole('button', { name: 'Try again' }).first().click(); await page.waitForTimeout(250); }
  await expect(page.locator('.births .inked')).toHaveCount(library.clips.length); await expect(page.getByText(/^22 hours of recording read/)).toBeVisible();
});

test('the review ends with what the software missed, and with an honest record', async ({ page, isMobile }) => {
  test.skip(isMobile); test.slow(); await page.goto('/#review?birth=DopMHRTrain0193'); await expect(page.getByText(/^\d+ stretch(es)? it left out follows? at the end|\. \d+ stretch(es)? it left out follows? at the end/)).toBeVisible(); await expect(page.locator('.sheet .number.blue')).toHaveCount(0); await expect(page.getByText(/^Moment \d+ of/)).toBeVisible(); await expect(page.locator('.track').last()).toContainText('after you decide');
  for (let i = 0; i < 60 && (await page.getByRole('button', { name: /^See \d+ stretch/ }).count()) === 0; i++) { await page.keyboard.press('m'); await page.waitForTimeout(120); if ((await page.getByRole('button', { name: /^See \d+ stretch/ }).count()) === 0) { await page.keyboard.press('Enter'); await page.waitForTimeout(80); } }
  // The sentence on top counts every stretch of the table that hides a slow heart, also the ones nobody decided yet.
  const slow = (await page.locator('.sheet td[data-name^="Slow heart"]').allTextContents()).filter((t) => /\d/.test(t)).length; expect(slow).toBeGreaterThan(1); await expect(page.locator('.sheet .danger')).toContainText(`In ${slow} stretches the baby’s heart was slow`);
  await page.getByRole('button', { name: /^See \d+ stretch/ }).click(); await expect(page.getByText(/^Not on the software’s list: \d+/)).toBeVisible(); await expect(page.getByText(/^In \d+ of \d+ seconds the electrode does not match\. Whose heartbeat was on the screen\?/)).toBeVisible();
  await page.keyboard.press('m'); await expect(page.getByText(/^You decided (\d+) of \1 moments the software listed, and 1 of \d+ stretch(es)? it left out\./)).toBeVisible(); await expect(page.getByText(/^Outside the listed moments the electrode shows the screen wrong for another/)).toBeVisible();
});

test('blocks the software can’t judge can be walked through one by one', async ({ page, isMobile }) => {
  test.skip(isMobile); await page.goto('/#review?birth=DopMHRTrain0193'); const go = page.getByRole('button', { name: /^(Go through the \d+ blocks|Look at the block)$/ }); await expect(go).toBeVisible(); await go.click();
  const of = Number(/of (\d+)/.exec(await page.getByText(/^Block 1 of \d+ that the software can’t tell\./).innerText())![1]);
  for (let k = 2; k <= of; k++) { await page.getByRole('button', { name: /^Next block/ }).click(); await expect(page.getByText(new RegExp(`^Block ${k} of ${of} `))).toBeVisible(); }
  await expect(page.getByRole('button', { name: /^Next block/ })).toHaveCount(0); await expect(page.getByText(`You looked at ${of} of ${of} block`)).toBeVisible();
});

test('own file: a real recording, a table, and files that do not work', async ({ page }) => {
  await page.goto('/#review'); const input = page.locator('#files'), clip = readdirSync(clips).find((f) => f.includes('0193'))!;
  const rows = 'belt,mother\n' + '140,80\n'.repeat(4 * 700);
  await input.setInputFiles([{ name: clip, mimeType: '', buffer: readFileSync(new URL(clip, clips)) }, { name: 'mine.csv', mimeType: 'text/csv', buffer: Buffer.from(rows) }, { name: 'broken.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') }, { name: 'empty.fhrm', mimeType: '', buffer: Buffer.alloc(0) }]);
  await expect(page.getByRole('alert').getByText('broken.csv')).toBeVisible(); await expect(page.getByRole('alert').getByText('empty.fhrm')).toBeVisible();
  await expect(page.getByText(/recording read in \d+ seconds?, on this computer/)).toBeVisible(); await expect(page.locator('.births tbody tr')).toHaveCount(2);
  // The files are still there after a look at another page.
  await page.getByRole('link', { name: 'Evidence' }).click(); await expect(page.locator('.compare').first()).toBeVisible(); await page.getByRole('link', { name: 'Review a birth' }).click(); await expect(page.locator('.births tbody tr')).toHaveCount(2);
  await page.getByRole('link', { name: 'mine' }).click(); await expect(page.getByText('In this birth there is no moment to look at again.', { exact: false })).toBeVisible();
});

test('own files: two births with one name keep their own reviews, and the way back stays open', async ({ page }) => {
  await page.goto('/#review'); const input = page.locator('#files'), rows = page.locator('.births tbody tr');
  // Two different births, exported under the same name and with the same length. The belt reads the mother in the middle.
  const birth = (baby: number, mother: number) => ({ name: 'good.csv', mimeType: 'text/csv', buffer: Buffer.from('belt,mother\n' + `${baby},${mother}\n`.repeat(4 * 400) + `${mother},${mother}\n`.repeat(4 * 120) + `${baby},${mother}\n`.repeat(4 * 380)) });
  await input.setInputFiles([birth(140, 80)]); await expect(rows).toHaveCount(1); await input.setInputFiles([birth(150, 95)]); await expect(rows).toHaveCount(2);
  await input.setInputFiles([birth(140, 80)]); await expect(rows).toHaveCount(2); // the same file again is the same recording
  await expect(page.getByText('These are your recordings.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'good', exact: true }).click(); await page.getByLabel('Case number').fill('A-17'); await expect(page.getByLabel('Case number')).toHaveValue('A-17');
  await page.getByRole('link', { name: 'All your recordings' }).click(); await page.getByRole('link', { name: 'good (2)', exact: true }).click(); await expect(page.getByRole('heading', { level: 1 })).toContainText('good (2)'); await expect(page.getByLabel('Case number')).toHaveValue('');
  await page.getByRole('link', { name: 'All your recordings' }).click(); await page.getByRole('button', { name: 'Show the 11 public births' }).click(); await expect(rows).toHaveCount(11);
  await page.getByRole('button', { name: 'Show your 2 recordings' }).click(); await expect(rows).toHaveCount(2); await page.getByRole('button', { name: 'Remove good (2) from the list' }).click(); await expect(rows).toHaveCount(1);
  // After a reload the file itself is gone, and the page says how to go on.
  await page.getByRole('link', { name: 'good', exact: true }).click(); await expect(page.getByLabel('Case number')).toHaveValue('A-17'); await page.reload(); await expect(page.getByText('To go on with the review of “good”, open the file again.', { exact: false })).toBeVisible();
  await input.setInputFiles([birth(140, 80)]); await page.getByRole('link', { name: 'good', exact: true }).click(); await expect(page.getByLabel('Case number')).toHaveValue('A-17');
});

test('evidence: the numbers on the page are the stored ones', async ({ page }) => {
  await page.goto('/#evidence'); await expect(page.getByRole('heading', { level: 1 })).toContainText('almost twice as many'); await expect(page.locator('.all-wrong')).toContainText('58%'); await expect(page.locator('.all-wrong')).toContainText('31%');
  await page.getByRole('link', { name: 'Here it misses a mix-up' }).click(); await expect(page.getByRole('heading', { name: 'Whose heartbeat is on that screen?' })).toBeVisible();
});

test('a failed load says so and can be tried again', async ({ page }) => {
  await page.route('**/data/library.json', (r) => r.abort()); await page.goto('/'); await expect(page.getByRole('heading', { name: 'This page did not load.' })).toBeVisible();
  await page.unroute('**/data/library.json'); await page.getByRole('button', { name: 'Try again' }).click(); await expect(page.getByRole('heading', { name: 'Whose heartbeat is on that screen?' })).toBeVisible();
});

test('reduced motion and a 320 pixel screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 320, height: 640 });
  for (const hash of ['', '#review', '#review?birth=DopMHRTrain0157', '#evidence']) { await page.goto(`/${hash}`); await expect(page.locator('main h1:visible').first()).toBeVisible(); await page.waitForTimeout(300); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); }
  await page.goto('/'); await page.getByRole('button', { name: 'Just show me' }).click(); await expect(page.getByRole('button', { name: 'Play what happened next' })).toBeVisible({ timeout: 1500 });
});
