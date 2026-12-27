import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const clips = new URL('../public/data/clips/', import.meta.url),
  library = JSON.parse(readFileSync(new URL('../public/data/library.json', import.meta.url), 'utf8')) as {
    cases: { clip: string; at: number; wrong: boolean }[];
    clips: { id: string }[];
    match: { belts: number; electrodes: number; births: number; position: number };
  };
const { stride: parameters } = JSON.parse(
  readFileSync(new URL('../public/data/model.json', import.meta.url), 'utf8'),
) as { stride: number };
const counts = JSON.parse(
  readFileSync(new URL('../public/data/counts.json', import.meta.url), 'utf8'),
) as Record<string, { wrong_seconds_near_the_mother: number; false_alarms_with_both_hearts_alike: number }>;
const ordinary = JSON.parse(readFileSync(new URL('../public/data/ordinary.json', import.meta.url), 'utf8'));
const onTest = JSON.parse(
    readFileSync(new URL('../public/data/ordinary_test.json', import.meta.url), 'utf8'),
  ),
  onTestOthers = JSON.parse(
    readFileSync(new URL('../public/data/opponents_test.json', import.meta.url), 'utf8'),
  ) as {
    same_false_flags: { caught: Record<string, number> }[];
    model_minus: Record<string, [number, number]>;
  };
const { where_the_gain_is: gain } = JSON.parse(
  readFileSync(new URL('../public/data/experiments.json', import.meta.url), 'utf8'),
) as { where_the_gain_is: { false_flag: number } };
const stats = JSON.parse(readFileSync(new URL('../public/data/test.json', import.meta.url), 'utf8')) as {
  events: Record<string, { events: number; caught: number }>;
  all: { rates: Record<string, { caught: number; false_flag: number; right_doubted: number }> };
  births: number;
  same_false_flags: {
    false_flag: number;
    model_caught: number;
    alarm_caught: number;
    wrong_minutes: number;
  }[];
};
const opponents = JSON.parse(
  readFileSync(new URL('../public/data/opponents.json', import.meta.url), 'utf8'),
) as { same_false_flags: { caught: Record<string, number> }[] };
const outside = new WeakMap<Page, string[]>();

/** Every page must work without another server, a microphone, a camera or any attached device. */
test.beforeEach(async ({ page, baseURL }) => {
  const list: string[] = [];
  outside.set(page, list);
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL!) && !/^(data|blob):/.test(r.url())) list.push(r.url());
  });
  page.on('pageerror', (e) => list.push(e.message));
  await page.addInitScript(() => {
    const w = window as unknown as { asked: string[] };
    w.asked = [];
    for (const name of ['bluetooth', 'serial', 'usb', 'hid', 'mediaDevices'])
      Object.defineProperty(navigator, name, {
        configurable: true,
        get() {
          w.asked.push(name);
          return undefined;
        },
      });
  });
});
test.afterEach(async ({ page }) => {
  expect(outside.get(page)).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { asked?: string[] }).asked ?? [])).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
const slider = (page: Page) => page.getByRole('slider', { name: 'Time in the recording' });

/** From the answer to all minutes of the birth. */
const whole = (page: Page) => page.getByRole('button', { name: 'See all 129 minutes' }).click();
/** The same, with a look at the replay before. */
async function replayed(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Replay the next nine minutes' }).click();
  await page.getByRole('button', { name: 'See all 129 minutes' }).click({ timeout: 12_000 });
}
const asks = (page: Page) => page.getByText('Whose heartbeat was on the screen?');

// The first screen: two hearts and one sensor. Take one for the baby's, and see whose it was.
type Way = 'mouse' | 'touch' | 'keys';
const sensor = (page: Page) => page.getByRole('slider', { name: 'Slide the sensor to the other heart' }),
  took = (page: Page) => page.getByRole('button', { name: 'That’s the baby' }),
  says = (page: Page) => page.locator('.sentence');
const middle = (page: Page, what: string) =>
  page.locator(what).evaluate((e) => {
    const r = e.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2] as [number, number];
  });
/** Moves the sensor to a heart, if it is not there yet, and waits until the monitor has its number. */
async function slideTo(page: Page, heart: 'baby' | 'mother', way: Way): Promise<void> {
  const [a, b] = await middle(page, heart === 'baby' ? '.belly .his' : '.belly .hers'),
    [x, y] = await middle(page, '.halo');
  if (way === 'keys') {
    if (Math.abs(a - x) > 30) await page.keyboard.press(a > x ? 'ArrowRight' : 'ArrowLeft');
  } else if (way === 'mouse') {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(a + 5, b, { steps: 12 });
    await page.mouse.up();
    if (Math.abs(a - x) < 10) await page.waitForTimeout(80);
  } else if (Math.abs(a - x) > 30) {
    await page.locator('.belly').scrollIntoViewIfNeeded();
    const [u, v] = await middle(page, '.halo'),
      [c, d] = await middle(page, heart === 'baby' ? '.belly .his' : '.belly .hers');
    await swipe(page, [u, v], [c, d]);
  }
  await expect(says(page)).toContainText(
    heart === 'baby' ? '61is the baby’s heart,says the monitor.' : '137is the baby’s heart,says the monitor.',
  );
  await expect
    .poll(async () =>
      Math.abs(
        (await middle(page, '.halo'))[0] -
          (await middle(page, heart === 'baby' ? '.belly .his' : '.belly .hers'))[0],
      ),
    )
    .toBeLessThan(2);
}
/** A real finger: the browser decides whether it slides the sensor or scrolls the page. */
async function swipe(page: Page, [x, y]: [number, number], [a, b]: [number, number]): Promise<void> {
  const cdp = await page.context().newCDPSession(page),
    send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: [number, number]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  await send('touchStart', [x, y]);
  for (let k = 1; k <= 12; k++) {
    await send('touchMove', [x + ((a - x) * k) / 12, y + ((b - y) * k) / 12]);
    await page.waitForTimeout(16);
  }
  await send('touchEnd');
  await cdp.detach();
}
const BLUE =
    ' Blue is an electrode on the baby’s head. Most births have none, and my AI never saw it. I chose this moment.',
  /** What the AI did without the electrode, in the five example moments. The test further down counts them again. */
  WITHOUT = [
    'The mix-up lasted 31 seconds. My AI caught 29, a simulated monitor alarm 3.',
    'The mix-up lasted 40 seconds. My AI caught 25, a simulated monitor alarm 5.',
    'My AI found no mix-up in the last 60 seconds. A simulated alarm rang in 3, by mistake.',
    'The mix-up lasted 65 seconds. My AI caught 3, a simulated monitor alarm 3.',
    'My AI doubted the number in 56 of the last 60 seconds. A simulated alarm stayed quiet.',
  ],
  /** The number on the screen in each of them. */
  SHOWN = [137, 141, 86, 151, 165],
  /** The row beside the marks speaks of the minute on view. The mix-up began in it and went on after it. */
  RANG = [
    'rang for 3 seconds in this minute, all in the mix-up',
    'quiet in this minute',
    'rang for 3 seconds in this minute',
    'rang for 16 seconds in this minute, 2 in the mix-up so far',
    'quiet in this minute',
  ];
/** Without motion this is the only headline of the replay, so it names the event, and that it is a replay. */
const STAYED =
  'It happened again. My AI kept doubting the number. The simulated alarm rang first. In this replay my AI took 19 seconds, then doubted nearly every one. The electrode could check 110 of the 467 shaded seconds.';
const ENDINGS: { name: string; path: ('baby' | 'mother')[]; press: string; told: string }[] = [
  {
    name: 'the first heart taken for the baby',
    path: [],
    press: 'That’s the baby',
    told: 'You took 137 for the baby’s heart. It was most likely the mother’s.',
  },
  {
    name: 'the mother taken after both',
    path: ['baby', 'mother'],
    press: 'That’s the baby',
    told: 'You took 137 for the baby’s heart. It was most likely the mother’s.',
  },
  {
    name: 'the baby found',
    path: ['baby'],
    press: 'That’s the baby',
    told: 'You found the baby. The monitor had not.',
  },
  {
    name: 'only shown',
    path: [],
    press: 'Just show me',
    told: '137 was not the baby’s heart. It was most likely the mother’s.',
  },
];
for (const way of ['mouse', 'touch', 'keys'] as const)
  for (const { name, path, press, told } of ENDINGS)
    test(
      `two hearts, by ${way}: ${name}`,
      { tag: way === 'touch' ? '@phone' : '@laptop' },
      async ({ page, isMobile, browserName }) => {
        await page.goto('/');
        await expect(
          page.getByRole('heading', { name: 'Two hearts beat here. Which one is the baby’s?' }),
        ).toBeVisible();
        await expect(says(page)).toContainText('137is the baby’s heart,says the monitor.');
        if (way === 'keys') {
          if (browserName === 'webkit') await sensor(page).focus();
          else
            for (let k = 0; k < 9 && !(await sensor(page).evaluate((e) => e === document.activeElement)); k++)
              await page.keyboard.press('Tab');
          await expect(sensor(page)).toBeFocused();
        }
        for (const heart of path) await slideTo(page, heart, way);
        const button = page.getByRole('button', { name: press });
        if (way === 'touch') await button.tap();
        else if (way === 'mouse') await button.click();
        else if (browserName === 'webkit') await button.press('Enter');
        else {
          for (let k = 0; k < 4 && !(await button.evaluate((e) => e === document.activeElement)); k++)
            await page.keyboard.press('Tab');
          await page.keyboard.press('Enter');
        }
        // The headline answers the question of the page. What the AI did stands below it, and small below that what is blue and that this moment was picked, at every size.
        await expect(page.locator('.caption')).toHaveText(`${told} ${WITHOUT[0]}${BLUE}`, {
          useInnerText: true,
        });
        await expect(page.locator('.caption .big')).toHaveText(told);
        await expect(page.locator('.caption .did')).toHaveText(WITHOUT[0]);
        await expect(page.locator('.caption')).toBeInViewport({ ratio: 1 });
        await expect(says(page)).toContainText('61');
        await expect(slider(page)).toHaveAttribute(
          'aria-valuetext',
          /^1:59:20\. Monitor 137\. Electrode 61\./,
        );
        await expect(page.locator('.names')).toContainText('the babymost likely the mother');
        await expect(page.locator('.belly input')).toBeDisabled();
        await expect(
          page.locator('.bar').getByRole('link', { name: 'Could you have noticed?' }),
        ).toBeFocused();
        await expect(page.locator('main h1')).toHaveCount(1);
        await expect(page.locator('.made-up')).toHaveText(
          isMobile
            ? 'Real heart rates, added places.'
            : 'The heart rates were recorded. The places and sounds are added.',
          { useInnerText: true },
        );
        await expect(page.locator('.purpose')).toHaveText(
          'For midwives and doctors who go back through a birth: where to look first, and what to learn for the next one. How do I know the baby’s heart was at 61? The two sensors came in separate files. Put them together yourself.',
        );
      },
    );

test('two hearts: whoever found the baby reads it at once, and the number changes only where the real monitor was', async ({
  page,
  isMobile,
}) => {
  type Seen = { words: string; tag: string; number: string; way: number; blue: boolean; told: boolean };
  for (const motion of ['no-preference', 'reduce'] as const)
    for (const label of ['That’s the baby', 'Just show me']) {
      const at = `${label}, ${motion}`;
      await page.emulateMedia({ reducedMotion: motion });
      await page.goto('about:blank');
      await page.goto('/');
      await slideTo(page, 'baby', isMobile ? 'touch' : 'mouse');
      await page.evaluate(() => {
        const w = window as unknown as { seen: Seen[] },
          x = (q: string) => {
            const r = document.querySelector(q)!.getBoundingClientRect();
            return r.x + r.width / 2;
          };
        w.seen = [];
        const look = () => {
          const told = !!document.querySelector('.belly.told'),
            from = x('.belly .his'),
            tag = document.querySelector<HTMLElement>('.belly > .tag'),
            now = {
              words: document.querySelector('.caption')!.textContent!.trim(),
              tag: tag && !tag.hidden ? tag.textContent! : '',
              number: document.querySelector('.sentence .n')!.textContent!,
              // 0 on the baby's heart, 1 on the mother's. With the answer the sensor is gone.
              way: told ? 1 : Math.round(((x('.halo') - from) / (x('.belly .hers') - from)) * 100) / 100 + 0,
              told,
              blue: !!document.querySelector('.art path.baby')!.getAttribute('d'),
            };
          if (JSON.stringify(w.seen.at(-1)) !== JSON.stringify(now)) w.seen.push(now);
          if (!told) requestAnimationFrame(look);
        };
        look();
      });
      await page.getByRole('button', { name: label }).click();
      await expect(page.locator('.belly.told'), at).toBeVisible();
      const all = (await page.evaluate(() => (window as unknown as { seen: Seen[] }).seen)).filter(
          (s) => s.words,
        ),
        found = label === 'That’s the baby';
      // Whoever only wants to see it and wants no motion has the sensor and its number back at once, together.
      expect(all[0], at).toMatchObject({
        words: found ? 'You found the baby.' : 'The real monitor was on the other heart.',
        ...(found || motion !== 'reduce' ? { number: '61', way: 0 } : { number: '137', way: 1 }),
        blue: false,
      });
      // As long as the sensor is not back, the number is the one it was taken for.
      expect(
        all.filter((s) => s.way < 1 && (s.number !== '61' || s.blue)),
        at,
      ).toEqual([]);
      expect(all.some((s) => s.way > 0.1 && s.way < 0.9) || motion === 'reduce', at).toBe(true);
      expect(
        all.filter((s) => s.way > 0 && !s.told && s.tag !== 'The real monitor was here.'),
        at,
      ).toEqual([]);
      // Then the number of the real monitor stands there for a moment, and after that the blue line comes.
      const back = all.findIndex((s) => s.number === '137'),
        blue = all.findIndex((s) => s.blue);
      expect(all[back], at).toMatchObject({ way: 1, blue: false });
      expect(blue, at).toBeGreaterThan(back);
      // Without motion the line stands there at once, together with the result, or with the word that the AI is still getting ready.
      expect(all[blue].words, at).toMatch(
        motion === 'reduce'
          ? /^(You found the baby\. The monitor had not\.|137 was not the baby’s heart\. It was most likely the mother’s\.) (The mix-up lasted|My AI is still getting ready)/
          : /^Now the sensor on the baby’s head answers\.$/,
      );
    }
});

test('before the answer, the page shows 61 only as one of two hearts and never says whose it is', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await expect(says(page)).toContainText('137');
  const way = isMobile ? 'touch' : 'mouse',
    text = () =>
      page.evaluate(
        () =>
          document.body.innerText +
          [...document.querySelectorAll('main > .moment > :not(.rest) *')]
            .flatMap((e) => ['aria-valuetext', 'aria-label', 'title'].map((n) => e.getAttribute(n) ?? ''))
            .join(' '),
      );
  expect(await text()).not.toMatch(/\b61\b/);
  await expect(slider(page)).toBeHidden();
  await expect(page.getByText('Slide the sensor to the other heart')).toBeVisible();
  await slideTo(page, 'baby', way);
  await expect(page.getByText('Slide the sensor to the other heart')).toBeHidden();
  expect(await text()).not.toMatch(/\b137\b/);
  await expect(page.getByRole('status').filter({ hasText: '61 beats a minute' })).toHaveCount(1);
  await expect(page.locator('.sentence .n').first()).toHaveCSS('color', 'rgb(23, 19, 15)');
  await expect(page.locator('.sentence .phrase').first()).toHaveCSS('color', 'rgb(23, 19, 15)');
  await expect(page.locator('.art path.baby')).toHaveAttribute('d', '');
  await expect(page.locator('.belly .his')).toHaveCSS('opacity', '0');
  await slideTo(page, 'mother', way);
  // The number runs along the line until it is drawn. Then the page says the new one.
  await expect(page.getByRole('status').filter({ hasText: '137 beats a minute' })).toHaveCount(1);
  expect(await text()).not.toMatch(/\b61\b/);
});

test(
  'the sensor always comes to rest on a heart: let go anywhere, tapped, or mirrored',
  { tag: '@laptop' },
  async ({ page }) => {
    for (const at of ['/', '/#moment?flip=1']) {
      await page.goto('about:blank');
      await page.goto(at);
      await expect(says(page)).toContainText('137');
      const [baby] = await middle(page, '.belly .his'),
        [mother] = await middle(page, '.belly .hers'),
        box = (await page.locator('.belly').boundingBox())!;
      expect(baby > mother).toBe(at === '/'); // a baby lying head down is heard low on the belly
      for (const [to, number] of [
        [box.x + 5, baby < mother ? 61 : 137],
        [(baby + mother) / 2 + 12 * Math.sign(baby - mother), 61],
        [(baby + mother) / 2 + 12 * Math.sign(mother - baby), 137],
        [box.x + box.width - 5, baby < mother ? 137 : 61],
      ] as const) {
        const [x, y] = await middle(page, '.halo');
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(to, y + 20, { steps: 8 });
        await page.mouse.up();
        await expect(says(page)).toContainText(`${number}is the baby’s heart,says the monitor.`);
        await expect
          .poll(async () => Math.abs((await middle(page, '.halo'))[0] - (number === 61 ? baby : mother)))
          .toBeLessThan(1);
      }
      // A click on the sensor sends it to the other heart.
      for (let k = 0; k < 2; k++) {
        const from = await says(page).innerText(),
          [x, y] = await middle(page, '.halo');
        await page.mouse.click(x, y);
        await expect(says(page)).toContainText(from.includes('137') ? '61is' : '137is');
        await page.waitForTimeout(700);
      }
    }
  },
);

test(
  'a second click never skips the answer, and holding Enter does not run through it',
  { tag: '@laptop' },
  async ({ page }) => {
    test.slow();
    const still = async () => {
      await page.waitForTimeout(700);
      await expect(page.locator('.caption')).toContainText('It was most likely the mother’s.');
      await expect(page.getByRole('button', { name: 'See all 129 minutes' })).toBeVisible();
      await expect(slider(page)).toHaveValue('7160');
    };
    for (const motion of ['no-preference', 'reduce'] as const) {
      await page.emulateMedia({ reducedMotion: motion });
      for (const label of ['That’s the baby', 'Just show me']) {
        await page.goto('about:blank');
        await page.goto('/');
        await page.getByRole('button', { name: label }).dblclick({ delay: 40 });
        await still();
      }
      for (const label of ['The baby’s', 'The mother’s', 'Just show me']) {
        await page.goto('about:blank');
        await page.goto('/#moment?case=1');
        const b = page.getByRole('button', { name: label }),
          [x, y] = await b.evaluate((e) => {
            const q = e.getBoundingClientRect();
            return [q.x + q.width / 2, q.y + q.height / 2];
          });
        await page.mouse.click(x, y);
        await page.waitForTimeout(200);
        await page.mouse.click(x, y);
        await expect(page.getByRole('button', { name: 'See all 129 minutes' })).toBeVisible();
        await expect(slider(page)).toHaveValue('7160');
      }
      await page.goto('about:blank');
      await page.goto('/');
      await took(page).focus();
      await page.keyboard.down('Enter');
      for (let k = 0; k < 12; k++) {
        await page.keyboard.down('Enter');
        await page.waitForTimeout(60);
      }
      await page.keyboard.up('Enter');
      await still();
    }
  },
);

test(
  'on a very short window the first words of the answer are in view',
  { tag: '@laptop' },
  async ({ page }) => {
    test.slow();
    for (const [width, height] of [
      [720, 450],
      [844, 390],
      [960, 470],
      [1280, 600],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto('about:blank');
      await page.goto('/');
      await took(page).scrollIntoViewIfNeeded();
      await took(page).click();
      await expect(page.locator('.caption')).toBeInViewport({ ratio: 1 });
      await whole(page);
      await expect(page.locator('.caption')).toContainText('In the 7 black boxes');
      await expect(page.locator('.caption')).toBeInViewport({ ratio: 1 });
    }
  },
);

test(
  'from the whole recording nothing hidden can be reached, and the way back from the review leads to the answer',
  { tag: '@laptop' },
  async ({ page }) => {
    await page.goto('/');
    await took(page).click();
    await whole(page);
    await expect(page.locator('.bar').getByRole('link', { name: 'Go through this birth' })).toBeFocused();
    expect(
      await slider(page).evaluate((e) => {
        (e as HTMLElement).focus();
        return e === document.activeElement;
      }),
    ).toBe(false);
    await page.getByRole('button', { name: 'Back to the minute' }).click();
    await expect(slider(page)).toHaveValue('7160');
    await page.getByRole('button', { name: 'Play it second by second' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'See the reveal again' }).click();
    await expect(page.locator('.belly')).toBeVisible();
    await whole(page);
    await page
      .locator('.bar')
      .getByRole('link', { name: 'Go through this birth' })
      .click({ delay: 20, timeout: 8000 });
    await expect(page.getByText(/^You decided: the baby’s\. The electrode disagrees/)).toBeVisible();
    await page.goBack();
    await expect(page.locator('.caption')).toContainText(BLUE.trim());
    // So does the way back from the evidence.
    await page.getByRole('link', { name: 'See how it was tested' }).click();
    await expect(page.locator('.all-wrong')).toBeVisible();
    await page.goBack();
    await expect(page.locator('.caption')).toContainText(BLUE.trim());
    // The name of the site leads back to the first question, however often.
    for (let k = 0; k < 2; k++) {
      await page.getByRole('link', { name: 'The moment' }).click();
      await expect(
        page.getByRole('heading', { name: 'Two hearts beat here. Which one is the baby’s?' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Just show me' }).click();
      await expect(page.locator('.caption')).toContainText('137 was not the baby’s heart.');
    }
  },
);

test(
  'listening leaves the recording alone: the AI answers the same before and after',
  { tag: '@laptop' },
  async ({ page }) => {
    const answers = async () => {
      await page.goto('/#review?birth=DopMHRTrain0157');
      await expect(asks(page)).toBeVisible();
      return page.evaluate(() =>
        [...document.querySelectorAll('.whole .box')]
          .map((e) => e.className + e.getAttribute('aria-label'))
          .concat([...document.querySelectorAll('.sheet tbody tr')].map((e) => e.textContent!)),
      );
    };
    const before = await answers();
    expect(before.length).toBeGreaterThan(26);
    await page.goto('about:blank');
    await page.goto('/');
    for (const heart of ['baby', 'mother', 'baby'] as const) await slideTo(page, heart, 'mouse');
    await took(page).click();
    await expect(page.getByRole('button', { name: 'Play it second by second' })).toBeVisible();
    // Finding the baby is no answer about the screen, so nothing is carried into the review.
    expect(await answers()).toEqual(before);
    await expect(page.getByText('This was your answer on the first page.')).toHaveCount(0);
    await page.goto('about:blank');
    await page.goto('/');
    await slideTo(page, 'mother', 'mouse');
    await took(page).click();
    await whole(page);
    await expect(page.locator('.stage .five.look')).toHaveCount(7);
    await expect(page.locator('.belly')).toBeHidden();
    await page.getByRole('button', { name: 'Back to the minute' }).click();
    await expect(page.locator('.belly')).toBeVisible();
    await page.goto('/#review?birth=DopMHRTrain0157');
    await expect(page.getByText('This was your answer on the first page.')).toBeVisible();
    await expect(page.locator('.sheet tbody tr').filter({ hasText: '1:59:01' })).toContainText('the baby’s');
  },
);

test('the first screen and a shared link tell a stranger what goes wrong and what the AI does', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Whose Heartbeat? When a birth monitor shows the wrong heart');
  for (const name of ['meta[name="description"]', 'meta[property="og:description"]'])
    await expect(page.locator(name)).toHaveAttribute(
      'content',
      "During labour, a belt on the mother's belly records the baby's heartbeat. If it picks up the mother's heart instead, a baby in trouble can look fine. My AI reads the recording after the birth and marks where to look again, so midwives and doctors can learn from it.",
    );
  // Right under the headline, in view without scrolling.
  const says = page.locator('.task p');
  await expect(says).toHaveText(
    'During labour, a belt on the mother’s belly records the baby’s heartbeat (CTG). Sometimes it picks up hers instead, and a baby in trouble can look fine. After the birth, my AI marks where to look.',
  );
  await expect(says).toHaveCSS('font-size', isMobile ? '16px' : '19px');
  for (const [width, height] of isMobile
    ? [[390, 844]]
    : [
        [1440, 900],
        [1024, 768],
      ]) {
    await page.setViewportSize({ width, height });
    await expect(says, `${width} by ${height}`).toBeInViewport({ ratio: 1 });
  }
  await page.goto('/#evidence');
  await expect(page).toHaveTitle('Evidence – Whose Heartbeat?');
});

test('the personal note stands at the end of the first page, far below the moment', async ({ page }) => {
  await page.goto('/');
  const line = page.locator('.why');
  await expect(page.locator('.hands')).toBeVisible();
  await expect(line).toBeHidden();
  await took(page).click();
  await expect(line).toBeVisible();
  await expect(line.locator('p')).toHaveText([
    'I was there when someone was being born. The technology failed. They almost didn’t make it.',
    'I’m keeping private who it was and what failed.',
    'I can’t go back to that birth. The births here are others, from public recordings. My AI goes back through them.',
  ]);
  await expect(page.getByRole('heading', { name: /^Why not just compare the two numbers/ })).toBeVisible();
  // Nothing but the footer comes after it, and it is several screens away from the numbers.
  expect(await line.evaluate((e) => e.nextElementSibling)).toBeNull();
  expect(await line.evaluate((e) => (e.getBoundingClientRect().top + scrollY) / innerHeight)).toBeGreaterThan(
    2,
  );
});

test('two hearts: nothing overlaps, and everything is on the first screen', async ({ page, isMobile }) => {
  test.slow();
  for (const [width, height] of isMobile
    ? [
        [390, 844],
        [390, 664],
        [375, 667],
        [360, 740],
        [320, 640],
      ]
    : [
        [1440, 900],
        [1280, 720],
        [1536, 695],
        [1366, 641],
        [1024, 768],
        [1920, 1080],
      ]) {
    await page.setViewportSize({ width, height });
    await page.goto('about:blank');
    await page.goto('/');
    await expect(says(page)).toContainText('137');
    const clash = (what: string) =>
      page.evaluate((what) => {
        const r = [...document.querySelectorAll(what)]
          .filter(
            (e) =>
              e.getClientRects().length &&
              getComputedStyle(e).opacity !== '0' &&
              getComputedStyle(e).visibility !== 'hidden' &&
              (e.matches('circle') || (e.textContent && e.textContent !== ',')),
          )
          .map((e) => {
            const b = e.getBoundingClientRect(),
              cut = e.matches('.n') ? 0.22 : e.matches('.phrase') ? 0.2 : 0.1;
            return {
              t: e.textContent || e.getAttribute('class') || 'sensor',
              x: b.left,
              r: b.right,
              y: b.top + b.height * cut,
              b: b.bottom - b.height * cut,
            };
          });
        return [
          ...r.filter((e) => e.r > innerWidth || e.x < 0).map((e) => `${e.t} | the edge`),
          ...r.flatMap((p, i) =>
            r
              .slice(i + 1)
              .filter((q) => p.x < q.r && q.x < p.r && p.y < q.b && q.y < p.b)
              .map((q) => `${p.t} | ${q.t}`),
          ),
        ];
      }, what);
    const words =
        '.task, .caption, .usual, .now, .mark, .track, .sentence .n, .sentence .phrase, .sentence .aside, .belly > .tag, .names .tag, .belly > button, .sensor circle:not(.halo), .belly.told .hers, .belly.told .his, .made-up, .hands button, .bar:not(.hands) button',
      at = `at ${width} by ${height}`;
    expect.soft(await clash(words), `start ${at}`).toEqual([]);
    for (const b of await page.locator('.hands button').all())
      await expect.soft(b, at).toBeInViewport({ ratio: 0.95 });
    // The sentence that says what this is stands above them.
    await expect.soft(page.locator('.task p'), at).toBeInViewport({ ratio: 1 });
    for (const heart of ['baby', 'mother'] as const) {
      await slideTo(page, heart, isMobile ? 'touch' : 'mouse');
      expect.soft(await clash(words), `${heart} ${at}`).toEqual([]);
    }
    await took(page).click();
    await expect(page.getByRole('button', { name: 'Play it second by second' })).toBeVisible();
    await page.waitForTimeout(600);
    expect.soft(await clash(words), `answer ${at}`).toEqual([]);
  }
});

test(
  'two hearts on a phone: a finger that moves up scrolls the page and leaves the sensor alone',
  { tag: '@phone' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await page.goto('/');
    await expect(says(page)).toContainText('137');
    const before = await sensor(page).inputValue(),
      belly = (await page.locator('.belly').boundingBox())!;
    await swipe(page, [300, belly.y + 60], [300, belly.y - 140]);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(60);
    expect(await sensor(page).inputValue()).toBe(before);
    // Nobody taps while the page is still moving.
    let last = -1;
    await expect
      .poll(
        async () => {
          const y = await page.evaluate(() => scrollY),
            still = y === last;
          last = y;
          return still;
        },
        { intervals: [150] },
      )
      .toBe(true);
    // A tap anywhere on the belly puts the sensor there.
    const [x, y] = await middle(page, '.belly .his');
    await page.touchscreen.tap(x, y + 30);
    await expect(says(page)).toContainText('61');
  },
);

test(
  'the hearts are silent until someone asks for sound, and beat only while the sensor is held',
  { tag: '@laptop' },
  async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { made: number; beats: number };
      w.made = w.beats = 0;
      const Real = window.AudioContext,
        start = OscillatorNode.prototype.start;
      window.AudioContext = class extends Real {
        constructor() {
          super();
          w.made++;
        }
      };
      OscillatorNode.prototype.start = function (...a) {
        w.beats++;
        return start.apply(this, a);
      };
    });
    const heard = () =>
        page.evaluate(() => {
          const w = window as unknown as { made: number; beats: number };
          return [w.made, w.beats];
        }),
      hold = async () => {
        const [x, y] = await middle(page, '.halo');
        await page.mouse.move(x, y);
        await page.mouse.down();
      };
    await page.goto('/');
    await slideTo(page, 'mother', 'mouse');
    await hold();
    await page.waitForTimeout(900);
    await page.mouse.up();
    expect(await heard()).toEqual([0, 0]);
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await expect(page.getByRole('button', { name: 'Turn sound off' })).toBeVisible();
    await page.waitForTimeout(2300);
    const idle = (await heard())[1];
    await page.waitForTimeout(900);
    expect((await heard())[1]).toBe(idle);
    await hold();
    await page.waitForTimeout(2200);
    const beats = ((await heard())[1] - idle) / 2;
    await page.mouse.up();
    expect(beats).toBeGreaterThanOrEqual(4);
    expect(beats).toBeLessThanOrEqual(6); // 137 a minute are five in 2.2 seconds
    await took(page).click();
    const end = (await heard())[1];
    await page.waitForTimeout(1200);
    expect((await heard())[1]).toBe(end);
  },
);

test('the moment, by button: question, electrode, what happened next', async ({ page, isMobile }) => {
  await page.goto('/#moment?case=1');
  await expect(page.getByRole('heading', { name: 'Whose heartbeat is on that screen?' })).toBeVisible();
  // Before the answer, no value from the electrode is anywhere on the page.
  await expect(page.locator('.sentence .b, .sentence .blue').first()).toHaveCSS('opacity', '0');
  await page.getByRole('button', { name: 'The baby’s', exact: true }).click();
  await expect(page.locator('.caption')).toHaveText(
    `You took 137 for the baby’s heart. It was most likely the mother’s. ${WITHOUT[0]}${BLUE}`,
  );
  await expect(page.locator('.sentence')).toContainText('61');
  await expect(slider(page)).toHaveAttribute(
    'aria-valuetext',
    /^1:59:20\. Monitor 137\. Electrode 61\. Mother’s pulse 127\. Simulated alarm not ringing\. AI: likely not the baby, answered 18 seconds later\.$/,
  );
  await expect(page.getByRole('heading', { name: 'The mix-up lasted about 31 seconds.' })).toBeVisible();
  await expect(page.getByText('3 seconds of the mix-up in which the simulated alarm rang')).toBeVisible();
  await expect(page.getByText('29 seconds of the mix-up flagged by my AI, 2 more unsure')).toBeVisible();
  // The AI first, the alarm below it. A second that was missed has an outline, so that it can be seen.
  await expect(page.locator('.ticks').first().locator('.look')).toHaveCount(29);
  await expect(page.locator('.ticks').last().locator('.look')).toHaveCount(3);
  await expect(page.locator('.ticks').last().locator('i:not(.look)').first()).toHaveCSS(
    'box-shadow',
    'rgb(94, 82, 76) 0px 0px 0px 1px inset',
  );
  // First how long and who caught it, then why it matters, the test, the whole birth, and the other moments.
  await expect(page.locator('.rest h2:visible')).toHaveText([
    'The mix-up lasted about 31 seconds.',
    'A normal number can hide a baby in trouble.',
    /^In 50 birth recordings it had never seen, my AI found/,
    'That was one minute. The birth was recorded for 129.',
    'Four more moments',
    /^Why not just compare the two numbers\?/,
  ]);
  // What the numbers show in detail is one click away, all of it in one place.
  const steps = page.locator('.rest details', { hasText: 'What happened here, step by step' });
  await expect(steps.getByRole('heading')).toHaveCount(0);
  await steps.locator('summary').click();
  await expect(steps.getByRole('heading')).toHaveText([
    'A contraction set in. The baby’s heart fell, and the number on the screen rose.',
    'Could the belt have counted the slow heart twice?',
    'A minute later it happened again, and this time it went on.',
  ]);
  await expect(
    steps.getByText(/^Twice 61 is 122, so it is a fair question, and this half minute/),
  ).toBeVisible();
  // Not every second the headline counts could be checked, and that is not folded away.
  await expect(
    page.getByText(
      'The electrode could check 27 of them, and every time the screen was more than 20 beats away.',
    ),
  ).toBeVisible();
  await page.getByText('How this was counted').click();
  await expect(
    page.getByText('The screen was within 10 beats of the mother’s pulse in 23 of the 26 seconds'),
  ).toBeVisible();
  await expect(
    page.getByText('At this second her sensor gave no new number, and the last one was 10 beats away.'),
  ).toBeVisible();
  await expect(
    page.getByText(
      'When the electrode falls silent, its last number counts for up to three more seconds, here and in the record of a birth. In the test it does not.',
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Play it second by second' }).click();
  await expect(
    page.getByText('Black is the monitor, blue the baby, dotted the mother’s pulse.'),
  ).toBeVisible();
  // A pause keeps what comes later hidden: the line of the screen does not grow.
  await page.getByRole('button', { name: 'Pause' }).click();
  const at = Number(await slider(page).inputValue()),
    drawn = await page.locator('.art .screen').first().getAttribute('d');
  expect(drawn!.length).toBeGreaterThan(20);
  await page.getByRole('button', { name: 'On 1 s' }).click();
  await expect(slider(page)).toHaveValue(String(at + 1));
  // The filled button leads to what gave the mix-up away. The whole birth stands beside it, the player and a replay that is named as one are links.
  await page.getByRole('button', { name: 'See the reveal again' }).click();
  await expect(page.locator('.bar button')).toHaveText([
    'See all 129 minutes',
    'Play it second by second',
    'Replay the next nine minutes',
  ]);
  await expect(page.locator('.bar > :first-child')).toHaveText('Could you have noticed?');
  expect(await page.locator('.bar > *').evaluateAll((all) => all.map((e) => e.className))).toEqual([
    'solid',
    'outlined',
    'plain',
    'plain',
  ]);
  await page.getByRole('button', { name: 'Replay the next nine minutes' }).click();
  // Time runs on as if the AI had been listening. Who caught it, and for how long, is said at the end.
  await expect(page.locator('.caption')).toHaveText(
    'It happened again a minute later. The simulated alarm rang first. Now my AI flags it.',
  );
  await expect(page.locator('.caption')).toHaveText(STAYED);
  await expect(page.locator('.tail')).toContainText(
    isMobile ? 'recording ran on 7 min 28 s' : 'After this flag the recording ran on for 7 min 28 s',
  );
  // The replay has shown a second one, so the heading below no longer speaks of “the” mix-up.
  await expect(
    page.getByRole('heading', { name: 'The first mix-up lasted about 31 seconds.' }),
  ).toBeVisible();
  await expect(page.locator('.purpose p')).toHaveCount(2);
  await expect(
    page
      .locator('.purpose')
      .getByText(
        'This is a replay of a finished recording. After its first flag in the shaded part the recording ran on for 7 minutes and 28 seconds. From 2:00:58 on, the screen was within 10 beats of the mother’s pulse in 94% of the seconds in which both gave a number, before that in 6%.',
      ),
  ).toBeVisible();
  await expect(
    page.getByText('Whether the baby was already born by then, the recording does not say.').first(),
  ).toBeVisible();
  await expect(page.locator('.tail')).toContainText('rang in 203 of');
  await expect(page.locator('.tail')).toContainText('flagged 448 of');
  // The flags are no confirmed hits. How little the electrode could check stands in the headline, the rest below the buttons, not in a fold.
  await expect(page.locator('.purpose p').first()).toHaveText(
    'The shaded part is where my AI doubted the number. The electrode could check 110 of its 467 seconds: the screen was wrong in 59 and right in 25. My AI also doubted 21 of the 25 seconds in which the screen was right. In 26 of the 110 checked seconds the two numbers were 8 to 20 beats apart.',
  );
  // The same birth, smaller, further down. It goes once the big view has been opened, and stays away.
  const below = page.getByRole('heading', { name: 'That was one minute. The birth was recorded for 129.' });
  await expect(below).toBeVisible();
  await page.getByRole('button', { name: 'See all 129 minutes' }).click();
  await expect(below).toBeHidden();
  // The headline says what black means, and how to read the other boxes.
  const read =
    'Every box is five minutes. White: no mix-up found. Striped: my AI can’t tell. Go through them moment by moment: you decide first, then my AI answers.';
  await expect(page.locator('.caption')).toHaveText(
    `In the 7 black boxes my AI doubts whose heart was on the screen. Those were ten minutes of 129. ${read}`,
  );
  await expect(page.locator('.stage .five.look')).toHaveCount(7);
  await page.getByRole('button', { name: 'Back to the minute' }).click();
  await expect(page.locator('.sentence')).toContainText('61');
  await expect(below).toBeHidden();
  await whole(page);
  await expect(page.getByRole('link', { name: 'Go through this birth' })).toHaveCount(1);
  await expect(page.locator('.caption')).toHaveText(
    `In the 7 black boxes my AI doubts whose heart was on the screen. The minute you just saw is one of 129. ${read}`,
  );
  // The answer given at the start stands in the record of the birth, and the review goes on with another moment.
  await page.locator('.bar').getByRole('link', { name: 'Go through this birth' }).click();
  await expect(page.getByText('This was your answer on the first page.')).toBeVisible();
  await expect(page.locator('.sheet tbody tr').filter({ hasText: '1:59:01' })).toContainText('the baby’s');
  await expect(page.getByText(/^You decided 1 of/)).toBeVisible();
});

/** One frame: the words, and where the chart begins, on the page and in the window. */
type Frame = { words: string; chart: number; stands: number; over: boolean };
/** Records what stands on the page in every frame, until `until` finds its text on a button. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { frames: Frame[] };
    w.frames = [];
    const look = () => {
      const text = (q: string) =>
          [...document.querySelectorAll<HTMLElement>(q)].map((e) => e.innerText ?? e.textContent).join(' '),
        words = `${text('.caption')} | ${text('.purpose')} | ${text('.tail .row, .tail .to-come, .tail .blue')}`,
        stands = Math.round(document.querySelector('.instrument')!.getBoundingClientRect().top),
        chart = Math.round(document.querySelector('.instrument')!.getBoundingClientRect().top + scrollY),
        over = [...document.querySelectorAll('.bar button')].some((e) => /^See all/.test(e.textContent!)),
        last = w.frames.at(-1);
      if (last?.words !== words || last.chart !== chart || last.stands !== stands || last.over !== over)
        w.frames.push({ words: words.replace(/\s+/g, ' '), chart, stands, over });
      requestAnimationFrame(look);
    };
    look();
  });
const frames = (page: Page) => page.evaluate(() => (window as unknown as { frames: Frame[] }).frames);

/** Where the shaded part of the chart begins and ends, zeros if there is none. */
const shade = (page: Page) =>
  page.evaluate(() => {
    const of = (n: string) => Number(document.querySelector('.art .moment')?.getAttribute(n) ?? 0);
    return [of('x'), of('x') + of('width')] as const;
  });
/** How many lines the headline takes. */
const lines = (page: Page) =>
  page.locator('.caption').evaluate((e) => {
    const range = document.createRange(),
      all: number[] = [];
    for (const t = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); t.nextNode();) {
      range.selectNodeContents(t.currentNode);
      for (const q of range.getClientRects()) if (q.width > 6) all.push(q.top);
    }
    // Two pieces of one line never stand more than a few pixels apart, two lines always do.
    return all.sort((a, b) => a - b).filter((y, i) => !i || y - all[i - 1] > 6).length;
  });

test(
  'every example moment, by button: the headline counts what the AI did without the electrode',
  { tag: '@laptop' },
  async ({ page }) => {
    test.slow();
    for (const [i, c] of library.cases.entries()) {
      for (const label of ['The baby’s', 'The mother’s', ...(i ? ['Neither'] : []), 'Just show me']) {
        await page.goto('about:blank');
        await page.goto(`/#moment?case=${i + 1}`);
        await page.getByRole('button', { name: label, exact: true }).click();
        await expect(page.locator('.caption .did')).toHaveText(WITHOUT[i]);
        await expect(page.locator('.caption')).toContainText(BLUE.trim());
        // One second cannot be right and wrong: whoever agrees with the electrode reads it, and nobody else does.
        const right = label === (c.wrong ? 'The mother’s' : 'The baby’s');
        const reply = await page.locator('.caption .big').innerText();
        expect(reply).toContain(String(SHOWN[i]));
        // Where the number was wrong, nobody reads that it was the baby's heart.
        expect(
          /^(You were right|This time the monitor was right)\. \d+ was the baby’s heart\.$/.test(reply),
        ).toBe(!c.wrong && ['The baby’s', 'Neither', 'Just show me'].includes(label));
        if (!reply.includes('not clearly the mother’s'))
          expect(reply.startsWith('You were right.')).toBe(right);
      }
      // The answer shows a minute that ends with this second. What of it belongs to the mix-up is shaded and named.
      await expect(page.locator('.track').first()).toHaveText(`Simulated alarm: ${RANG[i]}`);
      const part = c.wrong ? await page.locator('.art text.later').textContent() : '';
      expect(part).toMatch(c.wrong ? /^the first \d+ of \d+ seconds$/ : /^$/);
      const early = await shade(page);
      // The same seconds, one by one, as the chart says them. The shaded part of the chart is the mix-up.
      await page.getByRole('button', { name: 'Play it second by second' }).click();
      await slider(page).press('End');
      const [a, z] = await shade(page),
        all = await page.evaluate(() => {
          const s = document.querySelector<HTMLInputElement>('input.time')!,
            all: { t: number; x: number; says: string }[] = [];
          for (let t = Number(s.min); t <= Number(s.max); t++) {
            s.value = String(t);
            s.dispatchEvent(new Event('input', { bubbles: true }));
            all.push({
              t,
              x: Number(document.querySelector('.art .cursor')!.getAttribute('x1')),
              says: s.getAttribute('aria-valuetext')!,
            });
          }
          return all;
        }),
        inside = all.filter(({ x }) => x > a && x < z),
        minute = all.filter(({ t }) => t >= c.at - 60 && t < c.at),
        n = (what: RegExp, among: typeof all) => among.filter((e) => what.test(e.says)).length,
        numbers = (words: string) => (words.match(/\d+/g) ?? []).map(Number);
      const said = c.wrong ? inside : all.filter(({ t }) => t > c.at - 60 && t <= c.at),
        flags = n(c.wrong ? /AI: likely not/ : /AI: (likely not|unsure|low number, unsure)/, said),
        rings = n(/alarm ringing/, said);
      // The label of the shade counts the seconds up to this one, out of all of them.
      expect(numbers(part!), c.clip).toEqual(
        c.wrong ? [inside.filter(({ t }) => t <= c.at).length, inside.length] : [],
      );
      expect(numbers(WITHOUT[i]), c.clip).toEqual(
        (c.wrong ? [said.length, flags, rings] : [flags, said.length, rings]).filter((x) => c.wrong || x),
      );
      const rang = n(/alarm ringing/, minute),
        within = n(
          /alarm ringing/,
          minute.filter((e) => inside.includes(e)),
        );
      expect(numbers(RANG[i]), c.clip).toEqual([rang, within].filter((x, k) => x && (!k || x < rang)));
      // The shade of the answer begins with the mix-up and ends with the second of the question, not before and not after it.
      if (c.wrong) {
        const second = all[1].x - all[0].x,
          now = all.find((e) => e.t === c.at)!.x;
        expect(Math.abs(early[0] - a), c.clip).toBeLessThan(1);
        expect(early[1], c.clip).toBeGreaterThan(now);
        expect(early[1], c.clip).toBeLessThan(now + second);
        expect(z, c.clip).toBeGreaterThan(early[1] + second);
      } else expect([...early, a, z]).toEqual([0, 0, 0, 0]);
    }
  },
);

test('the replay, by button: no count shows before it has ended, and nothing moves', async ({ page }) => {
  await page.goto('/#moment?case=1&shown=1');
  const next = page.getByRole('button', { name: 'Replay the next nine minutes' });
  await expect(next).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.caption')).toContainText(WITHOUT[0]);
  const stood = await page.evaluate(() =>
    Math.round(document.querySelector('.instrument')!.getBoundingClientRect().top + scrollY),
  );
  await next.click();
  await watch(page);
  await expect(page.getByRole('button', { name: 'See all 129 minutes' })).toBeVisible({ timeout: 20_000 });
  // What belongs to the drawn belly has gone with it, down to the last word.
  expect(
    await page
      .locator('.made-up')
      .evaluateAll((all) =>
        all.some((e) =>
          [e, ...e.querySelectorAll('*')].some((x) =>
            x.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
          ),
        ),
      ),
  ).toBe(false);
  const seen = await frames(page),
    during = seen.filter((f) => !f.over);
  expect(during.length).toBeGreaterThan(2);
  expect(during.filter((f) => /\d/.test(f.words)).map((f) => f.words)).toEqual([]);
  expect(during.every((f) => f.words.includes('This is a replay of a finished recording.'))).toBe(true);
  expect(during.at(-1)!.words).toMatch(/\| Simulated alarm AI baby Here the electrode falls silent\.$/);
  expect([...new Set(seen.map((f) => f.chart))]).toEqual([stood]);
  // One thing after the other.
  expect([...new Set(seen.map((f) => f.words.split(' |')[0]))]).toEqual([
    'A replay: the recording runs on, as if my AI had been listening.',
    'It happened again a minute later. The simulated alarm rang first. Now my AI flags it.',
    STAYED,
  ]);
  // The lanes say the same numbers.
  await expect(page.locator('.tail .row').first()).toHaveText(
    /^Simulated alarm: rang in 203 of (the )?467 (shaded )?seconds$/,
  );
  // The AI's row is black from the first shaded second, although the alarm rang first. So it says that it looked back.
  await expect(page.locator('.tail .row').last()).toHaveText(
    /^AI: flagged 448 of (the )?467 (shaded )?seconds, (the first )?19 looking back$/,
  );
  // Without motion the last headline is the only one. It stands there at once and says what happened.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('.caption')).toContainText(BLUE.trim());
  await next.click();
  await expect(page.locator('.caption')).toHaveText(STAYED);
  await expect(page.locator('.caption')).toHaveText(/^It happened again\. .* In this replay/);
});

test('the end of the replay: what the electrode could check is in view, every line has its name, and no words overlap', async ({
  page,
  isMobile,
}) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of isMobile
    ? [
        [390, 844],
        [390, 664],
        [360, 740],
        [320, 640],
      ]
    : [
        [2560, 1440],
        [1440, 900],
        [1280, 720],
        [1024, 768],
        [768, 1024],
      ]) {
    const at = `at ${width} by ${height}`;
    await page.setViewportSize({ width, height });
    await page.goto('about:blank');
    await page.goto('/#moment?case=1&shown=1');
    await page.getByRole('button', { name: 'Replay the next nine minutes' }).click();
    const all = page.getByRole('button', { name: 'See all 129 minutes' }),
      names = page.locator('.tail :is(.name, .blue)');
    await expect(all).toBeVisible();
    // How little could be checked stands in the headline, beside what the AI doubted.
    await expect(page.locator('.caption'), at).toHaveText(STAYED);
    await expect(page.locator('.caption'), at).toBeInViewport({ ratio: 1 });
    expect(await lines(page), at).toBeLessThanOrEqual(width < 375 ? 9 : isMobile ? 7 : width < 1000 ? 4 : 3);
    await expect(all, at).toBeInViewport({ ratio: 1 });
    expect((await names.allTextContents()).sort(), at).toEqual([
      'Here the electrode falls silent.',
      'baby',
      'monitor',
      'mother',
    ]);
    // Her pulse ends before the monitor's line. Her name stands where it ends, not under the monitor's.
    const left = (name: string) =>
      page.locator('.tail .name', { hasText: name }).evaluate((e) => e.getBoundingClientRect().left);
    expect((await left('monitor')) - (await left('mother')), at).toBeGreaterThan(width < 760 ? 12 : 30);
    for (const line of await names.all()) await expect(line, at).toBeInViewport({ ratio: 0.99 });
    const met = await page.evaluate(() => {
      const r = [...document.querySelectorAll('.caption > span, .tail text')].map((e) => {
        const b = e.getBoundingClientRect(),
          cut = e.matches('text') ? 0.15 * b.height : 0;
        return { t: e.textContent, x: b.left, r: b.right, y: b.top + cut, b: b.bottom - cut };
      });
      return [
        ...r.filter((e) => e.x < 0 || e.r > innerWidth).map((e) => `${e.t} | the edge`),
        ...r.flatMap((p, i) =>
          r
            .slice(i + 1)
            .filter((q) => p.x < q.r && q.x < p.r && p.y < q.b && q.y < p.b)
            .map((q) => `${p.t} | ${q.t}`),
        ),
      ];
    });
    expect(met, at).toEqual([]);
  }
});

test('two hearts: my AI answers first, then the electrode, and the baby’s number stands alone for a second', async ({
  page,
}) => {
  await page.goto('/');
  await expect(says(page)).toContainText('137');
  // The AI has read this recording, so it answers from what it could know without the electrode. Only the pauses hold the rest back.
  await expect(page.locator('[data-read]')).toBeAttached();
  await page.evaluate(() => {
    const w = window as unknown as { came: Record<string, number> };
    w.came = {};
    const look = () => {
      const seen = {
        baby: Number(getComputedStyle(document.querySelector('.sentence .blue')!).opacity) > 0.99,
        did: !!document.querySelector('.caption .did'),
        rows: !!document.querySelector('.instrument.settled'),
        buttons: !!document.querySelector('.bar:not(.hands) button'),
      };
      for (const [k, yes] of Object.entries(seen)) if (yes) w.came[k] ??= performance.now();
      requestAnimationFrame(look);
    };
    look();
  });
  await took(page).click();
  await expect(page.getByRole('button', { name: 'Play it second by second' })).toBeVisible();
  const came = await page.evaluate(() => (window as unknown as { came: Record<string, number> }).came);
  expect(came.baby! - came.rows!, 'my AI before the electrode').toBeGreaterThan(1600);
  for (const k of ['did', 'buttons']) expect(came[k]! - came.baby!, k).toBeGreaterThan(950);
  // Whoever wants no motion gets everything at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#moment?case=1');
  await page.getByRole('button', { name: 'Just show me' }).click();
  await expect(page.locator('.caption .did')).toBeVisible({ timeout: 900 });
});

test('two hearts: what the AI did stands on the first screen, and the chart stays where it is', async ({
  page,
  isMobile,
}) => {
  test.slow();
  for (const [width, height] of isMobile
    ? [
        [390, 844],
        [375, 667],
        [360, 740],
      ]
    : [
        [1280, 720],
        [1366, 680],
        [1440, 810],
        [1440, 900],
        [1024, 768],
      ]) {
    const at = `at ${width} by ${height}`;
    await page.setViewportSize({ width, height });
    await page.goto('about:blank');
    await page.goto('/');
    await expect(says(page)).toContainText('137');
    await took(page).scrollIntoViewIfNeeded();
    await watch(page);
    await took(page).click();
    const caption = page.locator('.caption'),
      next = page.getByRole('link', { name: 'Could you have noticed?' });
    await expect(next).toBeVisible();
    await expect(caption, at).toContainText(WITHOUT[0]);
    await expect(caption, at).toBeInViewport({ ratio: 1 });
    // Whoever clicks once has to read there who knew it: what is blue, and that the AI never saw it, stand in the headline itself.
    await expect(caption, at).toHaveText(
      /Blue is an electrode on the baby’s head\. Most births have none, and my AI never saw it\. I chose this moment\.$/,
      { useInnerText: true },
    );
    // The answer, what the AI did, and what else belongs to it. On a phone three large lines, two middle ones and three or four small ones.
    expect(await lines(page), at).toBeLessThanOrEqual(isMobile ? 9 : 4);
    const size = (what: string) =>
      page.locator(what).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(await size('.caption .big'), at).toBeGreaterThanOrEqual(isMobile ? 24 : 26);
    expect(await size('.caption .did'), at).toBe(isMobile ? 18 : 22);
    expect(await size('.caption .small'), at).toBeLessThan(await size('.caption .did'));
    // The way on is in view without scrolling, also on a phone, where the belly makes room for it.
    await expect(next, at).toBeInViewport({ ratio: 1 });
    if (isMobile) {
      const top = (what: string) => page.locator(what).evaluate((e) => e.getBoundingClientRect().top);
      expect(await top('.belly'), at).toBeGreaterThan(await top('.bar'));
      await expect(page.locator('.belly'), at).toBeVisible();
    }
    // The chart may give way by a hair, from the question to the end of the answer. On a low phone the page scrolls with the longer text, and the chart stands still in the window.
    const tops = (await frames(page)).map((f) => (height <= 760 && isMobile ? f.stands : f.chart));
    expect(Math.max(...tops) - Math.min(...tops), at).toBeLessThan(5);
  }
});

test('every example moment, by button: the room for the answer is there before the question is answered', async ({
  page,
  isMobile,
}) => {
  test.slow();
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1024, height: 768 });
  for (const [i, c] of library.cases.entries()) {
    // In one of them the AI is still reading when the electrode answers. Its words come later and find their room.
    let send = () => {};
    if (i === 1) {
      const wait = new Promise<void>((done) => (send = done));
      await page.route('**/data/model.bin', async (r) => {
        await wait;
        await r.continue();
      });
    }
    await page.goto('about:blank');
    await page.goto(`/#moment?case=${i + 1}`);
    const answer = page.getByRole('button', { name: c.wrong ? 'The mother’s' : 'The baby’s', exact: true });
    await expect(answer).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await watch(page);
    await answer.click();
    await expect(page.getByRole('button', { name: 'Play it second by second' })).toBeVisible();
    if (i === 1) {
      await expect(page.locator('.caption .did')).toHaveText('My AI is still getting ready.');
      send();
    }
    await expect(page.locator('.caption')).toContainText(WITHOUT[i]);
    // On a phone one of them needs three large lines, three middle ones and three small ones. The way on stays in view all the same.
    expect(await lines(page), c.clip).toBeLessThanOrEqual(isMobile ? 9 : 5);
    await expect(page.getByRole('button', { name: /^See all/ }), c.clip).toBeInViewport({ ratio: 1 });
    expect(new Set((await frames(page)).map((f) => f.chart)).size, c.clip).toBe(1);
    expect(await collisions(page), c.clip).toEqual([]);
  }
});

test('all minutes: the line is grey, each doubted part turns black with its mark, and the electrode comes last', async ({
  page,
}) => {
  await page.goto('/#moment?case=1&shown=1');
  const all = page.getByRole('button', { name: 'See all 129 minutes' });
  await expect(all).toBeVisible({ timeout: 20_000 });
  type Seen = { state: string; marks: number; lines: number; line: string; baby: string };
  await page.evaluate(() => {
    const w = window as unknown as { seen: Seen[] };
    w.seen = [];
    const look = (root: HTMLElement) => {
      const css = (e: Element | null) => getComputedStyle(e!);
      w.seen.push({
        state: root.dataset.marks ?? 'on the way',
        marks: [...root.querySelectorAll('.ink')].filter((e) => css(e).transform === 'none').length,
        lines: [...root.querySelectorAll('.doubted')].filter((e) => css(e).opacity !== '0').length,
        line: css(root.querySelector('.screen')).stroke,
        baby: css(root.querySelector('.baby')).opacity,
      });
    };
    new MutationObserver((list) => {
      const root = document.querySelector<HTMLElement>('.stage .whole-birth:not(.tail)');
      if (root?.querySelector('.screen') && list.length) look(root);
    }).observe(document.querySelector('.stage')!, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-marks'],
    });
  });
  await all.click();
  const root = page.locator('.stage .whole-birth');
  await expect(root).toHaveAttribute('data-marks', 'filled', { timeout: 20_000 });
  const seen = await page.evaluate(() => (window as unknown as { seen: Seen[] }).seen),
    before = seen.filter((s) => s.state !== 'filled');
  // From the first frame to the last mark: a grey line, and nothing of what the AI never sees.
  expect([...new Set(seen.map((s) => s.state))]).toEqual(['on the way', 'settled', 'filling', 'filled']);
  expect(new Set(before.map((s) => s.line))).toEqual(new Set(['rgb(133, 119, 112)']));
  expect(new Set(before.map((s) => s.baby))).toEqual(new Set(['0']));
  expect(before.every((s) => !s.marks && !s.lines)).toBe(true);
  // The end: black in the doubted boxes, the grey of the list of births elsewhere, and the electrode.
  await expect(page.locator('.caption')).toContainText('In the 7 black boxes');
  await expect(root.locator('.screen')).toHaveCSS('stroke', 'rgb(133, 119, 112)');
  await expect(root.locator('.doubted')).toHaveCSS('stroke', 'rgb(23, 19, 15)');
  await expect(root.locator('.doubted')).toHaveCSS('opacity', '1');
  await expect(root.locator('.ink')).toHaveCount(7);
  for (const e of await root.locator('.ink').all()) await expect(e).toHaveCSS('transform', 'none');
  await expect(root.locator('.baby')).toHaveCSS('opacity', '1');
  // A look at the minutes before takes the place of this picture and does not lie over it.
  await page.getByText('What happened here, step by step').click();
  await page.getByRole('button', { name: 'See these minutes' }).click();
  await expect(root).toHaveCount(1);
});

test('the moment, by keyboard alone', async ({ page }) => {
  await page.goto('/#moment?case=1');
  const noticed = page.getByRole('link', { name: 'Could you have noticed?' });
  await expect(page.getByRole('button', { name: 'Just show me' })).toBeVisible();
  for (
    let i = 0;
    i < 12 && (await page.evaluate(() => document.activeElement?.textContent)) !== 'Just show me';
    i++
  )
    await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(noticed).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'See all 129 minutes' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.bar').getByRole('link', { name: 'Go through this birth' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Back to the minute' }).press('Enter');
  await expect(noticed).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'See all 129 minutes' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Play it second by second' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Replay the next nine minutes' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'See all 129 minutes' })).toBeFocused();
  await page.getByRole('button', { name: 'Back to the minute' }).press('Enter');
  await expect(noticed).toBeFocused();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('ArrowRight');
  await expect(slider(page)).toHaveValue('7161');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(slider(page)).toHaveValue('7151');
  await page.keyboard.press(' ');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.keyboard.press(' ');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

/** Words of the chart that overlap each other or leave the screen. */
const collisions = (page: Page) =>
  page.evaluate(() => {
    const r = [
      ...document.querySelectorAll(
        '.sentence .aside, .sentence .n, .sentence .phrase, .track, .art text.later',
      ),
    ]
      .filter((e) => getComputedStyle(e).opacity !== '0' && e.textContent !== ',')
      .map((e) => {
        const b = e.getBoundingClientRect(),
          cut = e.matches('.n') ? 0.22 : e.matches('.phrase') ? 0.2 : 0.12;
        return {
          t: e.textContent,
          x: b.left,
          r: b.right,
          y: b.top + b.height * cut,
          b: b.bottom - b.height * cut,
        };
      });
    return [
      ...r.filter((e) => e.r > innerWidth || e.x < 0).map((e) => `${e.t} | the edge`),
      ...r.flatMap((p, i) =>
        r
          .slice(i + 1)
          .filter((q) => p.x < q.r && q.x < p.r && p.y < q.b && q.y < p.b)
          .map((q) => `${p.t} | ${q.t}`),
      ),
    ];
  });

test('every case tells the truth about its second, and no words overlap', async ({ page, isMobile }) => {
  for (const [i, c] of library.cases.entries()) {
    await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 850 });
    await page.goto(`/#moment?case=${i + 1}`);
    // Before the answer there is no blue line, so nothing speaks of one.
    await expect(page.locator('.purpose')).toContainText(
      'During labour, a belt on the mother’s belly records the baby’s heartbeat (CTG). Sometimes it picks up hers instead, and a baby in trouble can look fine. After the birth, my AI marks where to look.',
    );
    await expect(page.getByText(/Blue is/)).toHaveCount(0);
    await page.getByRole('button', { name: c.wrong ? 'The mother’s' : 'The baby’s', exact: true }).click();
    await expect(
      page.getByText(
        /^(You were right\.|\d+ was not the baby’s heart, but not clearly the mother’s either\.)/,
      ),
    ).toBeVisible();
    await expect(page.locator('.caption')).toContainText('I chose this moment.');
    await expect(page.locator('.purpose')).toContainText(
      'For midwives and doctors who go back through a birth',
    );
    await expect(page.locator('.sentence')).toContainText(
      c.wrong ? / (below|above) the monitor/ : isMobile ? /Electrode: \d+\./ : /The electrode agrees: \d+\./,
    );
    await expect(page.locator('.track').last()).toContainText(/likely not the baby|unsure|no mix-up found/i);
    // A hollow number means one thing: the electrode shows another heart.
    await expect(page.locator('.sentence .n').first()).toHaveClass(c.wrong ? /hollow/ : /^n$/);
    // The small lines and the rows below never run into each other.
    for (const [width, height] of isMobile
      ? [
          [390, 844],
          [360, 740],
          [320, 640],
        ]
      : [
          [1440, 900],
          [1366, 640],
          [1280, 720],
          [1280, 600],
          [1024, 700],
        ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(420);
      expect.soft(await collisions(page), `${c.clip} at ${width} by ${height}`).toEqual([]);
      // The label of the usual range stands right at its edge, also beside a tall number.
      const gap = await page.evaluate(() => {
        const box = (e: string) => document.querySelector(e)!.getBoundingClientRect();
        return Math.min(
          Math.abs(box('.art .band').top - box('.usual').bottom),
          Math.abs(box('.usual').top - box('.art .band').bottom),
          Math.abs(box('.usual').top - box('.art .band').top),
          Math.abs(box('.usual').bottom - box('.art .band').bottom),
        );
      });
      // And it never covers a part of the monitor's line: that would look like a break in it.
      const covered = await page.evaluate(() => {
        const l = document.querySelector('.usual')!.getBoundingClientRect(),
          e = document.querySelector<SVGPathElement>('.art path.screen')!,
          m = e.getScreenCTM()!;
        for (let k = 0; k < e.getTotalLength(); k++) {
          const p = e.getPointAtLength(k).matrixTransform(m);
          if (p.x > l.left && p.x < l.right && p.y > l.top + 2 && p.y < l.bottom - 2) return true;
        }
        return false;
      });
      expect.soft(covered, `${c.clip}: line under the label at ${width} by ${height}`).toBe(false);
      expect.soft(gap, `${c.clip}: label at ${width} by ${height}`).toBeLessThan(6);
    }
  }
});

test('a grey mark is a doubt and no flag, and the player names the mix-up', async ({ page, isMobile }) => {
  // The AI was unsure about a number that was right.
  await page.goto('/#moment?case=5&shown=1');
  await expect(
    page.getByRole('heading', {
      name: 'The simulated alarm was quiet at this second. My AI doubted a correct number.',
    }),
  ).toBeVisible();
  await expect(page.locator('.track').last()).toHaveText('AI: unsure, possibly not the baby');
  // The row under the chart counts the time on view, a phone shows half of it. The mix-up is counted in the headline and in the block below, with the same numbers.
  await page.goto('/#moment?case=4&shown=1');
  await expect(page.locator('.track').first()).toHaveText(
    `Simulated alarm: ${isMobile ? 'rang 8 s, 2 in the mix-up so far' : RANG[3]}`,
  );
  await expect(page.locator('.caption')).toContainText(WITHOUT[3]);
  await expect(page.getByText('3 seconds of the mix-up in which the simulated alarm rang')).toBeVisible();
  for (const width of isMobile ? [390, 320] : [1440, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/#moment?case=1&shown=1');
    await page.reload();
    await page.getByRole('button', { name: 'Play it second by second' }).click();
    await slider(page).press('End');
    const name = page.locator('.art text', { hasText: 'the mix-up' });
    await expect(name).toBeVisible();
    const clear = await name.evaluate((e) => {
      const a = e.getBoundingClientRect(),
        b = document.querySelector('.usual')!.getBoundingClientRect();
      return a.bottom <= b.top + 1 || a.top >= b.bottom || a.left >= b.right;
    });
    expect(clear, `at ${width}`).toBe(true);
  }
});

test('the numbers beside the chart never cover each other', async ({ page, isMobile }) => {
  await page.goto(`/#moment?case=${isMobile ? 3 : 1}&shown=1`);
  await page.getByRole('button', { name: 'Play it second by second' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  expect(
    await page.evaluate(() => {
      const s = document.querySelector<HTMLInputElement>('input.time')!,
        bad: string[] = [];
      for (let t = Number(s.min); t <= Number(s.max); t++) {
        s.value = String(t);
        s.dispatchEvent(new Event('input', { bubbles: true }));
        const boxes = [...document.querySelectorAll<HTMLElement>('.column .reading')]
          .filter((e) => !e.hidden)
          .map((e) => {
            const r = [...e.children].filter((c) => c.textContent).map((c) => c.getBoundingClientRect());
            return {
              t: e.textContent,
              a: Math.min(...r.map((q) => q.top)),
              b: Math.max(...r.map((q) => q.bottom)),
            };
          })
          .sort((p, q) => p.a - q.a);
        boxes.slice(1).forEach((q, k) => {
          if (q.a - boxes[k].b < -6) bad.push(`${t}: ${boxes[k].t} | ${q.t}`);
        });
      }
      return bad;
    }),
  ).toEqual([]);
});

test('a double click on a button marks no text', { tag: '@laptop' }, async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Just show me' }).dblclick();
  await expect(page.getByRole('button', { name: 'See all 129 minutes' })).toBeVisible();
  await page.getByRole('button', { name: 'Replay the next nine minutes' }).dblclick();
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
});

test('the browser’s way back leads from the whole birth to the answer, and not out of the page', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#moment?case=1');
  await page.getByRole('button', { name: 'The baby’s', exact: true }).click();
  await whole(page);
  await expect(page.getByRole('button', { name: 'Back to the minute' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'See all 129 minutes' })).toBeVisible();
  await expect(page).toHaveURL(/#moment\?case=1&shown=1$/);
});

test('review: decide on a moment, then the electrode answers, then save', async ({ page, isMobile }) => {
  await page.goto('/#review');
  await expect(page.getByText(/^22 hours of recording read in \d+ seconds?, on this device/)).toBeVisible({
    timeout: 40_000,
  });
  // Before the first decision the visitor learns that not every moment on the list is real, where a birth is chosen and, if there is room, above the record.
  const { all, 'under 5%': calm } = onTest['locked births, moments on the list'];
  await expect(page.locator('.archive .real')).toContainText(
    `the electrode confirmed ${all.real} of the ${all.checked} listed moments it could check. In the births where under 5% of the numbers were wrong, it was ${calm.real} of ${calm.checked}.`,
  );
  await expect(page.locator('.archive .real')).toBeVisible();
  await expect(page.locator('.births tbody tr')).toHaveCount(library.clips.length);
  await expect(page.locator('.births tbody tr').nth(6)).toContainText('11 moments, 3 can be checked');
  // Someone without a recording of their own finds one to try, next to the button that opens it.
  await page.getByRole('button', { name: 'Open your own file' }).click();
  const sample = page.waitForEvent('download');
  await page.locator('.own-files').getByRole('button', { name: 'Save the example as a table' }).click();
  const example = readFileSync((await (await sample).path())!, 'utf8');
  expect(example).toMatch(/^\S*belt,mother/);
  // It shows all columns filled, also the one with the baby's own sensor, for 20 minutes.
  const lines = example.trim().split('\n').slice(1);
  expect(lines).toHaveLength(20 * 60 * 4);
  expect(lines.filter((l) => Number(l.split(',')[4]) > 0).length).toBeGreaterThan(lines.length / 2);
  await page.goto('/#review?birth=DopMHRTrain0157&at=7160');
  await expect(page.getByText(/Whose heartbeat was on the screen\?/)).toBeVisible();
  await expect(page.locator('.intro')).toContainText('My AI lists 11 moments to check, and you decide.');
  // Neither the chart, the table nor the spoken text gives the answer away before the decision.
  const row = page.locator('.sheet tr[aria-current]');
  // The line says it in one word where the column is narrow.
  await expect(page.locator('.track').first()).toHaveText(/hidden( until you decide)?$/);
  await expect(page.locator('.column')).not.toContainText('61');
  await expect(slider(page)).not.toHaveAttribute('aria-valuetext', /electrode/);
  await expect(row).toContainText('hidden until you decide');
  await expect(row).not.toContainText('likely');
  // Enter and Space never answer the question by accident.
  await page.locator('body').press('Enter');
  await expect(page.getByText(/Whose heartbeat was on the screen\?/)).toBeVisible();
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(
    page.getByText(
      /^You decided: the mother’s\. The electrode agrees that this was not the baby\. My AI: likely not the baby\. The baby’s heart was slow in these seconds: mostly around 69, lowest 60\.$/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(/^Of the \d+ seconds the electrode could check: \d+ not the baby\./),
  ).toBeVisible();
  await expect(page.locator('.column')).toContainText('61');
  await expect(
    page.getByText(
      /^In one moment the screen hid a slow heart: 27\sseconds at 1:59:01 into the recording\.$/,
    ),
  ).toBeVisible();
  // A decision can be changed, but the first answer stays.
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByRole('button', { name: /^Neither/ }).click();
  await expect(row).toContainText('neither, at first the mother’s');
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(row).toContainText('the mother’s, changed and changed back');
  // The record stays as wide as the page, from a small laptop down to a tablet.
  if (!isMobile)
    for (const width of [1200, 1179, 800, 1280]) {
      await page.setViewportSize({ width, height: 760 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
    }
  // A reload keeps the review.
  await page.getByLabel('Case number').fill('17/B');
  await page.getByLabel('Remarks').fill('Belt moved, "see" note');
  await page.reload();
  await expect(page.getByLabel('Case number')).toHaveValue('17/B');
  await expect(page.locator('.sheet tr[aria-current]')).toContainText('the mother’s');
  if (!isMobile) {
    // While the record is being read, a key does not decide on a chart nobody sees.
    await page.keyboard.press('n');
    await page.getByLabel('Remarks').scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.locator('body').press('m');
    await expect(row).toContainText('hidden until you decide');
    await expect(page.locator('.instrument')).toBeInViewport();
    await page.keyboard.press('p');
    await page.keyboard.press('n');
    await expect(page.getByText(/^Moment 8 of/)).toBeVisible();
    await expect(page.getByText(/Whose heartbeat was on the screen\?/)).toBeVisible();
    await page.keyboard.press('u');
    await expect(page.getByText(/^You decided: can’t tell/)).toBeVisible();
  }
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as a table' }).click();
  const table = readFileSync((await (await saved).path())!, 'utf8');
  expect(table.split('\n')[0]).toContain('reviewed_by');
  expect(table).toContain('17/B');
  expect(table).toContain('"Belt moved, ""see"" note"');
  expect(table).toMatch(/likely not the baby,mother,/);
});

test('review: where the electrode could check less than half of a moment, it speaks only of those seconds', async ({
  page,
}) => {
  await page.goto('/#review?birth=DopMHRTrain0157&at=7300');
  await expect(page.getByText(/^Moment 8 of 11/)).toBeVisible();
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(
    page.getByText(
      /^You decided: the mother’s\. The electrode agrees where it could check: not the baby in\s31\sof\s57\sseconds\. My AI: .+ In 26 of the 31 wrong seconds the baby’s heart was slow: between 60 and 100\.$/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      /^Of the 57 seconds the electrode could check: 31 not the baby, 11 the baby, 15 too close to call\./,
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByRole('button', { name: /^The baby’s/ }).click();
  await expect(
    page.getByText(
      /^You decided: the baby’s\. The electrode disagrees where it could check: not the baby in\s31\sof\s57\sseconds\./,
    ),
  ).toBeVisible();
});

test('review after the replay: it says what was seen before, marks it in the record, and offers a new birth', async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#moment?case=1');
  await page.getByRole('button', { name: 'The baby’s', exact: true }).click();
  await replayed(page);
  await page.locator('.bar').getByRole('link', { name: 'Go through this birth' }).click();
  const because = page.locator('.because'),
    row = (at: string) => page.locator('.sheet tbody tr').filter({ hasText: at }),
    sum = page.locator('.sheet .sum').last(),
    first = page.getByText('Decide first.', { exact: false }),
    other = page.getByRole('link', { name: 'Review a birth you have not seen' });
  // The first answer came before the electrode's. The moments after it were in the replay. The first page has just told the counts.
  await expect(because).toHaveText(
    'This was your answer on the first page. You have seen the answers to moments 8 to 11. Moments 1 to 6 are new, but no electrode can check them. ',
  );
  // The better way on is a button beside the first one, and nothing of the answer is cut off.
  await expect(page.locator('.dock .acts > *')).toHaveText([
    /^Next, 10 to decide/,
    'Review a birth you have not seen',
    'The record so far',
    'How to notice it',
    'Change',
  ]);
  // It opens with the second every review opens this moment with, and the record shows the same numbers.
  await expect(page.locator('.column')).toContainText('132');
  await expect(row('1:59:01')).toContainText('132');
  await expect(other).toHaveClass(/outlined/);
  for (const [width, height] of isMobile
    ? [[390, 844]]
    : [
        [1280, 720],
        [1440, 900],
      ]) {
    await page.setViewportSize({ width, height });
    for (const e of [
      page.locator('.what'),
      because,
      other,
      ...(await page.locator('.dock button:visible').all()),
    ])
      await expect(e, `at ${width} by ${height}`).toBeInViewport({ ratio: 1 });
  }
  if (!isMobile) {
    await page.setViewportSize({ width: 1024, height: 768 });
    for (const e of await page.locator('.dock .acts > *').all())
      await expect(e, 'at 1024 by 768').toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  await expect(row('1:59:01')).toContainText('the baby’s');
  await expect(page.locator('.sheet').getByText('answer seen before')).toHaveCount(0);
  await page.getByRole('button', { name: /^Next/ }).click();
  await expect(page.getByText(/^Moment 8 of 11/)).toBeVisible();
  await expect(because).toHaveText('You have seen the answer before. The record will say so.');
  await expect(first).toHaveCount(0);
  // What someone has seen survives a reload, like the decisions.
  await page.reload();
  await expect(page.getByText(/^Moment 8 of 11/)).toBeVisible();
  await expect(because).toHaveText('You have seen the answer before. The record will say so.');
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(row('2:00:58')).toContainText('the mother’sanswer seen before');
  await expect(sum).toContainText(
    'You had seen the answer to one of the 11 moments before you decided, so one answer is not compared with the electrode.',
  );
  await expect(page.locator('.sheet .notes')).toContainText('“Answer seen before” means');
  // A new moment is still asked about first, and its answer carries no mark.
  await row('30:14').getByRole('button').click();
  await expect(page.getByText(/^Moment 1 of 11/)).toBeVisible();
  if (!isMobile) await expect(first).toBeVisible();
  await page.getByRole('button', { name: /^I can’t tell/ }).click();
  await expect(row('30:14')).toContainText('can’t tell');
  await expect(row('30:14')).not.toContainText('answer seen before');
  // On paper and in the saved table the mark stands too.
  await page.emulateMedia({ media: 'print' });
  await expect(row('2:00:58').getByText('answer seen before')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as a table' }).click();
  const lines = readFileSync((await (await saved).path())!, 'utf8').split('\n'),
    column = lines[0].split(',').indexOf('answer_seen_before'),
    marked = (from: number) => lines.find((l) => l.startsWith(`Birth 7,,,${from},`))!.split(',')[column];
  expect(['7141', '7258', '1814'].map((s) => marked(Number(s)))).toEqual(['', 'yes', '']);
  // The other birth has nothing the first page has shown.
  await page.goto('/#review?birth=DopMHRTrain0158');
  await expect(asks(page)).toBeVisible();
  await expect(page.locator('.where:not(.because)')).toContainText(
    'We start with moment 5, because the electrode can check it.',
  );
  await expect(page.locator('.dock')).not.toContainText('You have seen');
  if (!isMobile) await expect(first).toBeVisible();
});

test('review: the birth offered as the next one opens with a normal number that hides a slow heart, and says that it was picked', async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#moment?case=1');
  await page.getByRole('button', { name: 'The baby’s', exact: true }).click();
  await replayed(page);
  await page.locator('.bar').getByRole('link', { name: 'Go through this birth' }).click();
  await page.getByRole('link', { name: 'Review a birth you have not seen' }).click();
  const because = page.locator('.because'),
    next = () => page.getByRole('button', { name: /^Next/ }).click();
  await expect(page.getByText(/^Moment 10 of 22/)).toBeVisible();
  await expect(asks(page)).toBeVisible();
  // The order stands with the number of the moment. Beside the question stands only what helps to answer it.
  await expect(page.locator('.where:not(.because)')).toContainText(
    'This moment was picked by hand. Moments 1 to 9 come at the end.',
  );
  await expect(because).toHaveText(
    'Black is the monitor, dotted the mother’s pulse. Decide first. Then the simulated alarm, my AI and the electrode answer.',
  );
  await expect(page.locator('.column')).toContainText('143');
  await expect(page.locator('.column')).not.toContainText('84');
  await page.getByRole('button', { name: /^The baby’s/ }).click();
  await expect(page.locator('.what')).toHaveText(
    /^You decided: the baby’s\. The electrode disagrees: this was not the baby\. My AI: likely not the baby\. .*slow: mostly around 84, lowest 72\.$/,
  );
  await expect(page.locator('.column')).toContainText('84');
  await expect(because).toContainText(
    'Of the 55 seconds the electrode could check: 49 not the baby, 2 the baby, 4 too close to call. My AI flagged all 55 seconds, the simulated alarm 35.',
  );
  await expect(because).not.toContainText('only asks');
  // On a wide chart the moment before it stands there too, still to be decided. Neither its alarm nor the AI's flags are drawn there yet.
  if (!isMobile)
    expect(
      await page.evaluate(() => {
        const open = document.querySelector('.art rect.later')!.getBoundingClientRect();
        return [...document.querySelectorAll('.art rect:is(.full, .half)')].filter(
          (e) => e.getBoundingClientRect().left < open.right - 1,
        ).length;
      }),
    ).toBe(0);
  // Then the ones after it, and after the last the others from the first one on, as announced.
  for (const k of [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 2]) {
    await next();
    await expect(page.getByText(new RegExp(`^Moment ${k} of 22`))).toBeVisible();
    await expect(page.locator('.talk')).not.toContainText('picked by hand');
    await page.getByRole('button', { name: /^I can’t tell/ }).click();
  }
  // A reload comes back to the moment that was open.
  await page.reload();
  await expect(page.getByText(/^Moment 2 of 22/)).toBeVisible();
  await expect(page.getByText(/^You decided: /)).toBeVisible();
  // Whoever has begun there is not sent back to the start by the first address.
  await page.goto('about:blank');
  await page.goto('/#review?birth=DopMHRTrain0147&at=7796');
  await expect(page.getByText(/^You decided: the baby’s\./)).toBeVisible();
  // Without that moment in its address the birth opens like every other.
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('about:blank');
  await page.goto('/#review?birth=DopMHRTrain0147');
  await expect(page.getByText(/^Moment 2 of 22/)).toBeVisible();
  await expect(page.locator('.talk')).not.toContainText('picked by hand');
});

test('review: the question, its chart and all five answers are in the window together', async ({
  page,
  isMobile,
}) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of isMobile
    ? [
        [390, 844],
        [390, 664],
      ]
    : [
        [1440, 900],
        [1440, 800],
        [1366, 650],
        [1280, 800],
        [1280, 720],
        [1280, 680],
        [1024, 768],
      ]) {
    const at = `at ${width} by ${height}`;
    await page.setViewportSize({ width: width!, height: height! });
    await page.goto('about:blank');
    await page.goto('/#review?birth=DopMHRTrain0147&at=7796');
    await expect(asks(page)).toBeVisible();
    await expect(page.locator('.dock .acts button')).toHaveCount(5);
    for (const b of await page.locator('.dock .acts button').all())
      await expect(b, at).toBeInViewport({ ratio: 1 });
    await expect(asks(page), at).toBeInViewport({ ratio: 1 });
    // The answers never lie over the chart, and nothing beside it is cut off by the edge of the window.
    const seen = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect(),
        words = document.createRange();
      words.selectNodeContents(document.querySelector('.track')!);
      return {
        over: box('.instrument').bottom - box('.dock').top,
        top: box('.instrument').top,
        right: words.getBoundingClientRect().right,
      };
    });
    expect(seen.over, at).toBeLessThanOrEqual(1);
    expect(seen.top, at).toBeGreaterThanOrEqual(0);
    expect(seen.right, at).toBeLessThanOrEqual(width!);
    const place = (e: Element) => {
        const { left, bottom } = e.getBoundingClientRect();
        return [Math.round(left), Math.round(bottom)];
      },
      answers = page.locator('.dock .acts button'),
      was = await answers.nth(isMobile ? 3 : 0).evaluate(place);
    // After the answer the name of the moment before it does not lie under the label of the usual range either.
    await page.getByRole('button', { name: /^The baby’s/ }).click();
    await expect(page.locator('.what')).toContainText('You decided');
    // The way on stands where the answers were, on a phone where their second row was. Then come the ways back.
    await expect(answers).toHaveText([/^Next, 21 to decide/, 'Change']);
    expect(await answers.first().evaluate(place), at).toEqual(was);
    const [change, before] = await Promise.all(
      [answers.nth(1), page.getByRole('button', { name: 'Previous' })].map((b) => b.evaluate(place)),
    );
    expect(before![0], at).toBeGreaterThan(change![0]!);
    const met = await page.evaluate(() => {
      const u = document.querySelector('.usual')!.getBoundingClientRect(),
        later = [...document.querySelectorAll('.art text.later')].map((e) => e.getBoundingClientRect());
      return later.filter(
        (r) => r.left < u.right && r.right > u.left && r.top + 3 < u.bottom && r.bottom - 3 > u.top,
      ).length;
    });
    expect(met, at).toBe(0);
    await page.evaluate(() => sessionStorage.clear());
  }
});

test('review: where the number is low, the page says why the AI only asks', async ({ page }) => {
  await page.goto('/#review?birth=DopMHRTrain0158&at=3496');
  await expect(page.getByText(/^Moment 7 of 12/)).toBeVisible();
  const because = page.locator('.because'),
    asks = 'Under 110 the AI asks instead of deciding, because a low number can also be a baby in trouble.';
  // Before the decision it would tell what the AI said.
  await expect(because).not.toContainText('Under 110');
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(because).toContainText(asks);
  await expect(because.getByText(asks)).toBeVisible();
  await expect(page.locator('.track').first()).toHaveText(/ringing/);
});

test(
  'review on a phone: the name of the usual range never covers the line to be judged',
  { tag: '@phone' },
  async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    /** Points of the drawn lines that lie under the label, and whether there is a label. */
    const under = () =>
      page.evaluate(() => {
        const label = document.querySelector<HTMLElement>('.instrument .usual')!,
          r = label.getBoundingClientRect();
        if (getComputedStyle(label).visibility === 'hidden') return { shown: false, met: 0 };
        let met = 0;
        for (const line of document.querySelectorAll<SVGPathElement>('.art :is(.screen, .baby)')) {
          const at = line.getScreenCTM()!;
          for (const [, x, y] of (line.getAttribute('d') ?? '').matchAll(
            /[ML]?\s*(-?[\d.]+)[ ,](-?[\d.]+)/g,
          )) {
            const p = new DOMPoint(Number(x), Number(y)).matrixTransform(at);
            if (p.x > r.left && p.x < r.right && p.y > r.top + 4 && p.y < r.bottom - 4) met++;
          }
        }
        return { shown: true, met };
      });
    await page.goto('/#review?birth=DopMHRTrain0158');
    await expect(page.getByText(/^Moment 5 of 12/)).toBeVisible();
    await expect(page.locator('.column')).toContainText('161');
    // The line stands where the label usually is. So the label stands under the band.
    expect(await under()).toEqual({ shown: true, met: 0 });
    await page.getByRole('button', { name: /^The baby’s/ }).click();
    await expect(page.locator('.what')).toContainText('You decided');
    // Now the electrode's line is there as well, and nothing is free. The scale still says 160 and 110.
    expect(await under()).toEqual({ shown: false, met: 0 });
    await expect(page.locator('.instrument .rate').first()).toHaveText('160');
    // In the next moment there is room again.
    await page.getByRole('button', { name: /^Next/ }).click();
    await expect(page.getByText(/^Moment 6 of 12/)).toBeVisible();
    expect(await under()).toEqual({ shown: true, met: 0 });
  },
);

test('review: whoever opens the account on the first page has read the answers to the moments after it', async ({
  page,
}) => {
  await page.goto('/#moment?case=1');
  await page.getByRole('button', { name: 'The baby’s', exact: true }).click();
  await page.getByText('What happened here, step by step').click();
  await expect(page.getByText(/My AI flagged 448 of these 467 seconds/)).toBeVisible();
  await page.locator('.rest').getByRole('link', { name: 'Go through this birth' }).click();
  await expect(page.locator('.because')).toContainText('You have seen the answers to moments 8 to 11.');
  await page.getByRole('button', { name: /^Next/ }).click();
  await expect(page.getByText(/^Moment 8 of 11/)).toBeVisible();
  await expect(page.locator('.because')).toContainText(
    'You have seen the answer before. The record will say so.',
  );
});

test('review: an answer from the first page about a moment the AI left out is kept, and nobody is asked again', async ({
  page,
}) => {
  await page.goto('/#moment?case=4');
  await page.getByRole('button', { name: 'The mother’s', exact: true }).click();
  await page.locator('.rest').getByRole('link', { name: 'Go through this birth' }).click();
  // The moment comes at the end, so the review opens like any other.
  await expect(asks(page)).toBeVisible();
  await expect(page.locator('.where:not(.because)')).toContainText(
    'You have seen the answer to moment 4, so we start with moment 2. Moment 1 comes at the end.',
  );
  const row = page.locator('.sheet tbody tr').filter({ hasText: '29:42' });
  await expect(row).toContainText('the mother’s');
  await expect(row).not.toContainText('answer seen before');
});

test(
  'review: only what was really on the screen counts as seen, and the first answer on the first page stays',
  { tag: '@laptop' },
  async ({ page }) => {
    const because = page.locator('.because'),
      row = (at: string) => page.locator('.sheet tbody tr').filter({ hasText: at }),
      say = (name: string) => page.getByRole('button', { name, exact: true }).click();
    // A second answer to the same question does not replace the first one.
    await page.goto('/#moment?case=1');
    await say('The mother’s');
    await expect(page.getByRole('button', { name: 'See all 129 minutes' })).toBeVisible();
    await page.goto('/#moment?case=2');
    await expect(page.getByRole('button', { name: 'Neither' })).toBeVisible();
    await page.goto('/#moment?case=1');
    await say('The baby’s');
    // The replay is left just after the AI's first flag, 19 seconds into moment 8.
    await say('Replay the next nine minutes');
    await expect(page.locator('.caption')).toHaveText(/^It happened again a minute later/);
    await page.goto('/#review?birth=DopMHRTrain0157');
    await expect(because).toContainText(
      'This was your answer on the first page. You have seen the answer to moment 8. Moments 1 to 6 come at the end',
    );
    await expect(row('1:59:01')).toContainText('the mother’s');
    await expect(row('1:59:01')).not.toContainText('answer seen before');
    // Whoever lets time run on the first page sees more than the minute.
    await page.goto('/#moment?case=5');
    await say('The baby’s');
    await say('Play it second by second');
    await page.getByRole('slider', { name: 'Time in the recording' }).press('End');
    await page.goto('/#review?birth=DopMHRTrain0154');
    await expect(because).toContainText('You have seen the answers to moments 30 and 32.');
    // An answer after the electrode's is marked.
    await page.goto('/#moment?case=2');
    await say('Just show me');
    await expect(page.locator('.caption')).toContainText('Blue is an electrode on the baby’s head.');
    await page.goto('/#moment?case=3');
    await expect(page.getByRole('button', { name: 'Neither' })).toBeVisible();
    await page.goto('/#moment?case=2');
    await say('The mother’s');
    await page.goto('/#review?birth=DopMHRTrain0147');
    await expect(row('2:28:09')).toContainText('the mother’sanswer seen before');
  },
);

test('review after the finished record: nothing there is new any more, and the page says so', async ({
  page,
}) => {
  await page.goto('/#review?birth=DopMHRTrain0157&example=1');
  await page.getByRole('button', { name: 'Clear the example' }).click();
  await expect(asks(page)).toBeVisible();
  await expect(page.locator('.because')).toHaveText(
    'You have seen the answers to moments 1 to 11. Review a birth you have not seen. ',
  );
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(page.locator('.sheet tr[aria-current]')).toContainText('answer seen before');
  await expect(page.locator('.sheet .sum').last()).toContainText(
    'You had seen the answer to one of the 11 moments before you decided, so one answer is not compared with the electrode.',
  );
  await page.getByRole('link', { name: 'All births' }).click();
  await page.goto('/#review?birth=DopMHRTrain0157');
  await expect(page.getByText(/^Moment 8 of 11/)).toBeVisible();
  await expect(page.locator('.because')).toHaveText(
    'You have seen the answer before. The record will say so.',
  );
});

test(
  'review: on a phone the whole moment is on the chart before the question is answered',
  { tag: '@phone' },
  async ({ page }) => {
    const seconds = async () => [
      Number(await slider(page).getAttribute('min')),
      Number(await slider(page).getAttribute('max')) + 1,
    ];
    for (const [width, height] of [
      [390, 844],
      [390, 664],
      [360, 740],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto('about:blank');
      // 1 min 57 s, more than the 75 seconds the chart usually shows there.
      await page.goto('/#review?birth=DopMHRTrain0157&at=7300');
      await expect(page.getByText(/^Moment 8 of 11: 1 min 57 s from 2:00:58/)).toBeVisible();
      await expect(asks(page)).toBeVisible();
      const [from, to] = await seconds();
      expect(from).toBeLessThan(7258);
      expect(to).toBeGreaterThan(7258 + 117);
      const [a, z] = await shade(page),
        chart = (await page.locator('.instrument').boundingBox())!;
      expect(a).toBeGreaterThan(44);
      expect(z).toBeLessThan(chart.width - 92);
      expect(((z - a) / (chart.width - 44 - 92 - 16)) * (to - from)).toBeCloseTo(117, 0);
      // A short one has the usual scale again.
      await page.getByRole('button', { name: 'Previous' }).click();
      await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
      const [b, y] = await seconds();
      expect(y - b).toBe(75);
    }
  },
);

test(
  'review: a letter answers the question from the page, but not from a link or the record',
  { tag: '@laptop' },
  async ({ page }) => {
    // High enough that the chart and the record are both in view.
    await page.setViewportSize({ width: 1440, height: 2000 });
    await page.goto('/#review?birth=DopMHRTrain0157');
    await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
    const none = page.getByText(/^You decided 0 of 11/);
    for (const e of [
      page.getByRole('link', { name: 'All births' }),
      page.getByRole('link', { name: 'Evidence' }),
      page.locator('.foot a').first(),
      page.getByRole('button', { name: 'Print', exact: true }),
      page.locator('.sheet tbody button').first(),
    ]) {
      await e.focus();
      for (const key of ['b', 'm', 'x', 'c', 'u', 'n', 'p']) await page.keyboard.press(key);
      await expect(e).toBeFocused();
      await expect(asks(page)).toBeVisible();
      await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
      await expect(none).toBeVisible();
    }
    // The buttons of the chart belong to the question. So does a moment that was opened from the record.
    await page.getByRole('button', { name: 'Wider view' }).focus();
    await page.keyboard.press('n');
    await expect(page.getByText(/^Moment 8 of 11/)).toBeVisible();
    await page.locator('.sheet tbody button', { hasText: '1:59:01' }).click();
    await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
    await page.keyboard.press('b');
    await expect(page.getByText(/^You decided: the baby’s\./)).toBeVisible();
    await expect(page.getByText(/^You decided 1 of 11/)).toBeVisible();
  },
);

test('review: the record shows the same second of a moment, wherever the visitor looked before deciding', async ({
  page,
}) => {
  const row = page.locator('.sheet tbody tr').filter({ hasText: '1:59:01' }),
    numbers = async () => (await row.locator('.number').allTextContents()).slice(0, 3);
  await page.goto('/#review?birth=DopMHRTrain0157&example=1');
  await expect(row).toContainText('27 s, about 69');
  const example = await numbers();
  expect(example).toEqual(['132', 'none', '69']);
  for (const at of ['', '&at=7160', '&at=7170']) {
    await page.goto('about:blank');
    await page.goto(`/#review?birth=DopMHRTrain0157${at}`);
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
    await page.getByRole('button', { name: /^The mother’s/ }).click();
    await expect(row).toContainText('27 s, about 69');
    expect(await numbers(), at).toEqual(example);
  }
  await expect(page.locator('.sheet thead .number')).toHaveText([
    /^Screen, at.the.mark$/,
    /^Mother, at.the.mark$/,
    /^Electrode, at.the.mark$/,
  ]);
});

test('review: the second half of a double click presses nothing that has just appeared', async ({ page }) => {
  await page.goto('/#review?birth=DopMHRTrain0157');
  await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
  await page.getByRole('button', { name: /^The baby’s/ }).dblclick();
  await expect(page.locator('.what')).toContainText('You decided: the baby’s.');
  await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
});

const FINISHED = '/#review?birth=DopMHRTrain0157&example=1',
  stored = (page: Page) =>
    page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('review ')));
test('review: someone who is always wrong reads it, and the order of the moments is explained', async ({
  page,
  isMobile,
}) => {
  await page.goto('/#review?birth=DopMHRTrain0157');
  const order = page.locator('.where:not(.because)'),
    sum = page.locator('.sheet .sum').last(),
    says = async (name: RegExp) => {
      await page.getByRole('button', { name }).click();
      await expect(page.locator('.what')).toContainText(/^You decided/);
    },
    next = () => page.getByRole('button', { name: /^Next/ }).click();
  await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
  await expect(order).toContainText(
    'We start with moment 7, because the electrode can check it. Moments 1 to 6 come at the end.',
  );
  await says(/^The baby’s/);
  await expect(page.locator('.sheet tr[aria-current]')).toContainText('the electrode disagrees');
  await expect(sum).toContainText('It disagrees with your answer.');
  for (const wanted of ['none of your 2 answers', 'none of your 3 answers']) {
    await next();
    await says(/^The baby’s/);
    await expect(sum).toContainText(`It agrees with ${wanted}.`);
  }
  // Nothing can check the rest, so the electrode has nothing to say about it.
  for (const k of [10, 11]) {
    await next();
    await expect(page.getByText(new RegExp(`^Moment ${k} of 11`))).toBeVisible();
    await says(/^The baby’s/);
  }
  await expect(page.locator('.sheet').getByText('the electrode disagrees')).toHaveCount(3);
  await next();
  await expect(page.getByText(/^Moment 1 of 11/)).toBeVisible();
  await expect(order).toContainText('Now moments 1 to 6. No electrode can check them.');
  await says(/^I can’t tell/);
  await next();
  await expect(order).not.toContainText('Now moments');
  // A line far above the usual range does not carry its label away.
  await page.goto('/#review?birth=DopMHRTrain0157&at=4365');
  await expect(page.getByText(/^Moment 5 of 11/)).toBeVisible();
  const gap = () =>
    page.evaluate(() => {
      const band = document.querySelector('.instrument .band')!.getBoundingClientRect().top,
        label = document.querySelector('.instrument .usual')!.getBoundingClientRect().bottom;
      return band - label;
    });
  await expect.poll(gap).toBeLessThan(8);
  expect(await gap()).toBeGreaterThanOrEqual(0);
  // With that line in it, the table still fits into the page.
  for (const width of isMobile ? [390, 320] : [1180, 1240, 1280, 1300, 1380]) {
    await page.setViewportSize({ width, height: 800 });
    expect
      .soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `at ${width}`)
      .toBeLessThanOrEqual(0);
  }
});

test(
  'review: no dashed edge runs through the label of the usual range',
  { tag: '@laptop' },
  async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.goto('/#review?birth=DopMHRTrain0130&at=1170');
    await expect(asks(page)).toBeVisible();
    await page.keyboard.press('m');
    await expect(page.getByText('Still to decide', { exact: true })).toBeVisible();
    const [label, edge] = await page.evaluate(() =>
      ['.usual', '.art rect.later'].map((e) => document.querySelector(e)!.getBoundingClientRect().toJSON()),
    );
    // The edge of the next moment crosses the place of the label, so the label has the colour of the page behind it.
    expect(edge.left).toBeGreaterThan(label.left);
    expect(edge.left).toBeLessThan(label.right);
    await expect(page.locator('.usual')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  },
);

test('review: a finished record can be seen, and leaves nothing behind', async ({ page, isMobile }) => {
  await page.goto('/#review');
  const link = page.getByRole('link', { name: 'See a finished record' }),
    rows = page.locator('.sheet tbody tr'),
    title = page.getByRole('heading', { name: 'The record of this birth' }),
    note = page.locator('.sheet .example');
  if (isMobile) await link.tap();
  else await link.press('Enter');
  await expect(page).toHaveURL(/#review\?birth=DopMHRTrain0157&example=1$/);
  // It opens at the record, and a screen reader hears its name and that these are examples.
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(title).toHaveAccessibleDescription(/^Example decisions\. Clear them to decide yourself\./);
  await expect(note).toBeInViewport({ ratio: 1 });
  await expect(rows).toHaveCount(12);
  await expect(rows.filter({ hasText: 'example' })).toHaveCount(12);
  // The page has put the focus there, so the keys printed on the buttons still work. The first one only leads back to the chart.
  if (!isMobile) {
    await page.keyboard.press('n');
    await expect(page.locator('.dock')).toBeInViewport();
    await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
    await page.keyboard.press('n');
    await expect(page.getByText(/^Moment 8 of 11/)).toBeVisible();
  }
  await expect(rows.filter({ hasText: 'hidden until you decide' })).toHaveCount(0);
  await expect(
    page.getByText(
      /^The example decides 11 of 11 moments the AI listed, and the one it left out\. .* It agrees with all 3 of the example answers\.$/,
    ),
  ).toBeVisible();
  // The result first, exact, and with everything it leaves out.
  await expect(
    page.getByText(
      /^In 3 moments the screen hid a slow heart: 1\smin\s16\ss together, the longest 27\sseconds at 1:59:01 into the recording\.$/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      /^In all, the electrode measured a slow heart for 3\smin\s7\ss\. The monitor showed 110 or more for 1\smin\s52\ss of it: the 1\smin\s16\ss above, and 36\ss in short pieces or within 20\sbeats of the baby’s number\.$/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      'That the screen hid a slow heart is shown by the electrode on the baby’s head. It gave numbers for 14 of the 129 minutes.',
    ),
  ).toBeVisible();
  await expect(
    page.getByText(/^Outside the listed moments the AI flagged 36\sseconds and was unsure for 7\sminutes\.$/),
  ).toBeVisible();
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as a table' }).click();
  expect(
    readFileSync((await (await saved).path())!, 'utf8').match(/example decision, research demo/g),
  ).toHaveLength(12);
  expect(await stored(page)).toEqual([]);
  // The birth itself is still open.
  await page.goto('/#review?birth=DopMHRTrain0157');
  await expect(asks(page)).toBeVisible();
  await expect(note).toBeHidden();
  await expect(page.getByText(/^You decided 0 of 11/)).toBeVisible();
  // While moments are open, no total tells how much still hides in them.
  await expect(page.getByText(/In all, the electrode measured/)).toBeHidden();
  // The address alone leads there as well. Clearing asks the first question.
  await page.goto('about:blank');
  await page.goto(FINISHED);
  await expect(title).toBeFocused();
  await page.getByRole('button', { name: 'Clear the example' }).press('Enter');
  await expect(asks(page)).toBeFocused();
  await expect(asks(page)).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveURL(/#review\?birth=DopMHRTrain0157$/);
  await expect(page.getByText(/^You decided 0 of 11/)).toBeVisible();
  await expect(note).toBeHidden();
});

test(
  'review: a finished record has two printed pages, on A4 and on US Letter',
  { tag: '@laptop' },
  async ({ page }) => {
    await page.goto(FINISHED);
    await expect(page.locator('.sheet tbody tr')).toHaveCount(12);
    for (const format of ['A4', 'Letter']) {
      const pages = (await page.pdf({ format })).toString('latin1').match(/\/Type\s*\/Page\b/g);
      expect(pages, format).toHaveLength(2);
    }
    // Where a longer record needs more pages, no paragraph is cut in two.
    await page.emulateMedia({ media: 'print' });
    const cut = await page
      .locator('.sheet p, .sheet ~ .part p, .sheet tr')
      .evaluateAll((all) => all.filter((e) => getComputedStyle(e).breakInside !== 'avoid').length);
    expect(cut).toBe(0);
  },
);

test('review: the example never replaces what someone decided, and says so once they change something', async ({
  page,
}) => {
  await page.goto('/#review?birth=DopMHRTrain0157&at=7160');
  const own = page.locator('.sheet tbody tr').filter({ hasText: '1:59:01' }),
    other = page.locator('.sheet tbody tr').filter({ hasText: '30:14' }),
    note = page.locator('.sheet .example');
  await expect(page.getByText(/^Moment 7 of 11/)).toBeVisible();
  await page.getByRole('button', { name: /^Neither/ }).click();
  await expect(own).toContainText('neither');
  const before = await page.evaluate(() => sessionStorage.getItem('review DopMHRTrain0157'));
  await page.goto(FINISHED);
  await expect(note).toContainText('11 of these 12 are example decisions.');
  await expect(own).toContainText('neither');
  await expect(own).not.toContainText('example');
  await expect(other).toContainText('the mother’sexample');
  expect(await page.evaluate(() => sessionStorage.getItem('review DopMHRTrain0157'))).toBe(before);
  // Now one of the examples is changed. From here on it is the visitor's record, and the rest stays marked.
  await other.getByRole('button').click();
  await expect(page.getByText(/^The example says: the mother’s\./)).toBeVisible();
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByRole('button', { name: /^It changed/ }).click();
  await expect(page.getByText(/^You decided: it changed\./)).toBeVisible();
  await page.goto('/#review?birth=DopMHRTrain0157');
  await page.reload();
  await expect(note).toContainText('10 of these 12 are example decisions.');
  await expect(other).toContainText('it changed');
  await page.getByRole('button', { name: 'Clear the example' }).click();
  await expect(note).toBeHidden();
  await expect(page.getByText(/^You decided 2 of 11/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^You decided 2 of 11/)).toBeVisible();
  await expect(own).toContainText('neither');
});

test('the slow heart was not counted twice: the first page leads to the seconds that show it', async ({
  page,
}) => {
  await page.goto('/#moment?case=1&shown=1');
  await page.getByText('What happened here, step by step').click();
  const link = page.getByRole('link', { name: '2:02:40: see these seconds' });
  await expect(link).toHaveText('2:02:40');
  await link.click();
  await expect(page).toHaveURL(/#review\?birth=DopMHRTrain0157&example=1&at=7360$/);
  // The electrode answers there, although the visitor has not decided anything, and it says that this is an example.
  await expect(page.getByText(/^The example says: the mother’s\./)).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: /Monitor 13\d\..*Electrode 60\..*Mother’s pulse 13\d/ }),
  ).toHaveCount(1);
  await expect(page.locator('.instrument')).toBeInViewport();
  expect(await stored(page)).toEqual([]);
});

test('the sheet of births: it says what to do first, and every name is a link one can see', async ({
  page,
  isMobile,
}) => {
  await page.goto('/#review');
  await expect(page.locator('.lede')).toHaveText(
    'They were recorded during labour. After a difficult birth, midwives and doctors go back through hours like these to learn what happened. A black box is five minutes with something to look at. In a striped one my AI can’t tell.',
  );
  const start = page.getByRole('link', { name: 'Start with Birth 5' }),
    rows = page.locator('.births tbody tr');
  await expect(start).toHaveClass(/solid/);
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.sheet-row').first()).toBeInViewport({ ratio: 1 });
  // In the order the page names, and the ones it speaks of are marked.
  await expect(page.getByLabel('Order')).toHaveValue('as');
  await expect(page.getByLabel('Order').locator('option').first()).toHaveText('by number');
  await expect(rows.locator('a')).toHaveText(library.clips.map((_, k) => `Birth ${k + 1}`));
  await expect(rows.nth(6)).toContainText('the one from the first page');
  await expect(rows.nth(4)).toContainText('picked by hand to start with');
  const lines = await rows.locator('a').evaluateAll((all) =>
    all.map((a) => {
      const s = getComputedStyle(a);
      return `${s.textDecorationLine} ${s.textDecorationColor === s.color}`;
    }),
  );
  expect(new Set(lines)).toEqual(new Set(['underline true']));
  // The rules for own files wait where files are chosen.
  const rules = page.getByText('They stay on this device.', { exact: false }),
    opener = page.getByRole('button', { name: 'Open your own file' });
  await expect(rules).toBeHidden();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  if (isMobile) await opener.tap();
  else await opener.press('Enter');
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
  await expect(rules).toBeVisible();
  // The button and the name in the list lead to the same moment.
  await expect(rows.nth(4).locator('a')).toHaveAttribute('href', (await start.getAttribute('href'))!);
  await start.click();
  await expect(page.getByText(/^Moment 10 of 22/)).toBeVisible();
  await expect(asks(page)).toBeVisible();
});

test('the sheet of births: a click on a line opens the birth at that minute', async ({ page }) => {
  await page.goto('/#review');
  await expect(page.locator('.births .inked')).toHaveCount(library.clips.length);
  const row = page.locator('.sheet-row').nth(6);
  await row.scrollIntoViewIfNeeded();
  const box = (await row.boundingBox())!;
  const at = async (share: number) => {
    await row.click({ position: { x: box.width * share, y: 20 } });
    await expect(page).toHaveURL(/#review\?birth=.*&at=\d+/);
    return new URL(page.url()).hash.match(/at=(\d+)/)![1]!;
  };
  // This is Birth 7. Its middle is quiet, its end is black: there the nearest listed moment opens.
  await expect(slider(page)).toHaveCount(0);
  const quiet = await at(0.5);
  await expect(slider(page)).toHaveValue(quiet);
  await page.goBack();
  await expect(page.locator('.births .inked')).toHaveCount(library.clips.length);
  await at(0.96);
  await expect(page.getByText(/^Moment (7|8|9|10|11) of 11/)).toBeVisible();
});

test(
  'a tap on a black box opens its nearest moment, also between two of them',
  { tag: '@laptop' },
  async ({ page }) => {
    await page.goto('/#review?birth=DopMHRTrain0157');
    await expect(asks(page)).toBeVisible();
    for (const box of await page.locator('.whole .box.look').all()) {
      await box.click();
      await expect(page.getByText(/^Moment \d+ of/)).toBeVisible();
      await expect(page.locator('.sheet tr[aria-current]')).toHaveCount(1);
    }
  },
);

test('a recording that does not load can be tried again, and is not counted', async ({ page }) => {
  const last = library.clips.at(-1)!.id;
  await page.route(`**/clips/${last}*`, (r) => r.abort());
  await page.goto('/#review');
  await expect(page.getByText('Not read')).toBeVisible();
  await expect(page.getByText(/^(18|19|20|21) hours of recording read in/)).toBeVisible();
  await page.unroute(`**/clips/${last}*`);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Not read')).toBeHidden();
  await expect(page.locator('.births .inked')).toHaveCount(library.clips.length);
  await expect(page.getByText('22 hours of recording read, on this device.')).toBeVisible();
});

test('a second visit to the list names the same hours in the same time', async ({ page }) => {
  // One birth is read alone. The others arrive late, so that their time can't be taken for the wait of the second visit.
  await page.goto('/#review?birth=DopMHRTrain0157');
  await expect(asks(page)).toBeVisible();
  await page.route('**/clips/*', async (r) => {
    await new Promise((done) => setTimeout(done, 3000));
    await r.continue();
  });
  await page.getByRole('link', { name: 'Review a birth' }).click();
  const state = page.locator('.archive .state'),
    read =
      /^22 hours of recording read in (\d+) seconds?, on this device\. My AI lists 153 moments, 146 minutes in total\.$/;
  await expect(state).toHaveText(read);
  const first = (await state.textContent())!;
  // Only the time in which the network reads is counted, not the three seconds on the way. A fast computer needs two.
  expect(Number(read.exec(first)![1])).toBeGreaterThanOrEqual(1);
  await page.getByRole('link', { name: 'Evidence' }).click();
  await expect(page.locator('.all-wrong')).toBeVisible();
  await page.getByRole('link', { name: 'Review a birth' }).click();
  await expect(page.locator('.births .inked')).toHaveCount(library.clips.length);
  await expect(state).toHaveText(first);
});

test('a connection that is gone for a while leaves nothing hanging', { tag: '@laptop' }, async ({ page }) => {
  // From the first page one birth is already there. Straight to the list, none is.
  for (const way of ['/', '/#review']) {
    await page.goto('about:blank');
    if (way === '/') {
      await page.goto(way);
      await expect(page.getByRole('button', { name: 'Just show me' })).toBeVisible();
      await page.route(/worker|clips/, (r) => r.abort());
      await page.getByRole('link', { name: 'Review a birth' }).click();
    } else {
      await page.route(/worker|clips/, (r) => r.abort());
      await page.goto(way);
    }
    // The reason stands there once for all of them, with one button, and nothing leads to a birth that is not there.
    const state = page.locator('.archive .state');
    await expect(state).toContainText('could');
    if (way === '/') {
      // How many had come before the line was cut depends on the browser. The number has to fit the list.
      const missing = await page.getByText('Not read').count();
      expect(missing).toBeGreaterThan(library.clips.length / 2);
      await expect(state).toContainText(
        `${missing} of the ${library.clips.length} recordings could not be read. Check your connection.`,
      );
    } else {
      await expect(state).toContainText('None of the recordings could be read. Check your connection.');
      await expect(page.getByText('Not read')).toHaveCount(library.clips.length);
    }
    await expect(page.getByText('Check your connection', { exact: false })).toHaveCount(1);
    const start = page.locator('.archive .tools .solid').first();
    await expect(start).toHaveAttribute('aria-disabled', 'true');
    await expect(start).not.toHaveAttribute('href', /./);
    await page.unroute(/worker|clips/);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('.births .inked')).toHaveCount(library.clips.length);
    await expect(page.getByText(/^22 hours of recording read/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Start with Birth 5' })).toHaveAttribute('href', /birth=/);
  }
});

test(
  'the review ends with what the AI missed, and with an honest record',
  { tag: '@laptop' },
  async ({ page }) => {
    test.slow();
    await page.goto('/#review?birth=DopMHRTrain0193');
    await expect(
      page.getByText(
        /^\d+ moments? it left out follows? at the end|\. \d+ moments? it left out follows? at the end/,
      ),
    ).toBeVisible();
    await expect(page.locator('.sheet .number.blue')).toHaveCount(0);
    await expect(page.getByText(/^Moment \d+ of/)).toBeVisible();
    await expect(page.locator('.track').last()).toHaveText(
      /^AI: listed (this moment|this|it), details (after you decide|later)$/,
    );
    for (
      let i = 0;
      i < 60 && (await page.getByRole('button', { name: /^See \d+ moment/ }).count()) === 0;
      i++
    ) {
      await page.keyboard.press('m');
      await page.waitForTimeout(120);
      if ((await page.getByRole('button', { name: /^See \d+ moment/ }).count()) === 0) {
        await page.keyboard.press('Enter');
        await page.waitForTimeout(80);
      }
    }
    // The sentence on top counts every moment of the table that hides a slow heart, also the ones nobody decided yet.
    const slow = (await page.locator('.sheet td[data-name^="Hidden slow heart"]').allTextContents()).filter(
      (t) => /\d/.test(t),
    ).length;
    expect(slow).toBeGreaterThan(1);
    await expect(page.locator('.sheet .danger')).toContainText(
      `In ${slow} moments the screen hid a slow heart: `,
    );
    await page.getByRole('button', { name: /^See \d+ moment/ }).click();
    await expect(page.getByText(/^Not on the AI’s list: \d+/)).toBeVisible();
    await expect(
      page.getByText(
        /^In \d+ of \d+ seconds the electrode does not match\. Whose heartbeat was on the screen\?/,
      ),
    ).toBeVisible();
    await page.keyboard.press('m');
    await expect(
      page.getByText(/^You decided (\d+) of \1 moments the AI listed, and 1 of the \d+ it left out\./),
    ).toBeVisible();
    await expect(
      page.getByText(/^Outside the listed moments the electrode shows the screen wrong for another/),
    ).toBeVisible();
  },
);

test('boxes the AI can’t judge can be walked through one by one', { tag: '@laptop' }, async ({ page }) => {
  await page.goto('/#review?birth=DopMHRTrain0193');
  const go = page.getByRole('button', { name: /^(Go through the \d+ boxes|Look at the box)$/ });
  await expect(go).toBeVisible();
  await go.click();
  const of = Number(
    /of (\d+)/.exec(await page.getByText(/^Box 1 of \d+ that the AI can’t tell\./).innerText())![1],
  );
  for (let k = 2; k <= of; k++) {
    await page.getByRole('button', { name: /^Next box/ }).click();
    await expect(page.getByText(new RegExp(`^Box ${k} of ${of} `))).toBeVisible();
  }
  await expect(page.getByRole('button', { name: /^Next box/ })).toHaveCount(0);
  await expect(page.getByText(`You looked at ${of} of ${of} box`)).toBeVisible();
});

test('a box counts as looked at, whichever way led there', { tag: '@laptop' }, async ({ page }) => {
  await page.goto('/#review?birth=DopMHRTrain0140');
  const label = page.getByText(/^Box \d+ of \d+ that the AI can’t tell\./),
    next = page.getByRole('button', { name: /^Next box/ });
  await expect(page.getByRole('button', { name: /^Go through the \d+ boxes$/ })).toBeVisible();
  // The first striped box is opened with a click on the whole recording, and only the rest with the button.
  const strip = (await page.locator('.whole svg.over').boundingBox())!;
  for (let x = 4; x < strip.width && !(await label.isVisible()); x += 12)
    await page.mouse.click(strip.x + x, strip.y + strip.height / 2);
  const [, first, of] = /^Box (\d+) of (\d+)/.exec(await label.innerText())!.map(Number);
  expect(first).toBe(1);
  await expect(page.getByText(`You looked at 1 of ${of} boxes`)).toBeVisible();
  for (let k = 2; k <= of; k++) {
    await next.click();
    await expect(page.getByText(new RegExp(`^Box ${k} of ${of} `))).toBeVisible();
  }
  await expect(page.getByText(`You looked at ${of} of ${of} boxes`)).toBeVisible();
});

test('own file: a real recording, a table, and files that do not work', async ({ page }) => {
  await page.goto('/#review');
  const input = page.locator('#files'),
    clip = readdirSync(clips).find((f) => f.includes('0193'))!;
  const rows = 'belt,mother\n' + '140,80\n'.repeat(4 * 700);
  await input.setInputFiles([
    { name: clip, mimeType: '', buffer: readFileSync(new URL(clip, clips)) },
    { name: 'mine.csv', mimeType: 'text/csv', buffer: Buffer.from(rows) },
    { name: 'broken.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') },
    { name: 'empty.fhrm', mimeType: '', buffer: Buffer.alloc(0) },
  ]);
  await expect(page.getByRole('alert').getByText('broken.csv')).toBeVisible();
  await expect(page.getByRole('alert').getByText('empty.fhrm')).toBeVisible();
  await expect(page.getByText(/recording read in \d+ seconds?, on this device/)).toBeVisible();
  await expect(page.locator('.births tbody tr')).toHaveCount(2);
  // The files are still there after a look at another page.
  await page.getByRole('link', { name: 'Evidence' }).click();
  await expect(page.locator('.all-wrong')).toBeVisible();
  await page.getByRole('link', { name: 'Review a birth' }).click();
  await expect(page.locator('.births tbody tr')).toHaveCount(2);
  await page.getByRole('link', { name: 'mine', exact: true }).click();
  await expect(
    page.getByText('In this birth there is no moment to look at again.', { exact: false }),
  ).toBeVisible();
});

test('own file: what came of it is on the screen and has the keyboard, on a phone too', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#review');
  await page.getByRole('button', { name: 'Open your own file' }).click();
  const input = page.locator('#files'),
    problems = page.locator('.problems'),
    photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(90_000, 0xa7)]),
    table = Buffer.from(
      'seconds,belt,mother\n' + Array.from({ length: 2800 }, (_, i) => `${i / 4},140,80\n`).join(''),
    );
  for (const [name, buffer] of [
    ['photo.jpg', photo],
    ['small.jpg', photo.subarray(0, 20)],
  ] as const) {
    await input.setInputFiles([{ name, mimeType: 'image/jpeg', buffer }]);
    await expect(problems).toHaveText(`${name}: This is not a recording. Choose a .fhrm or .csv file.`);
    await expect(problems).toBeFocused();
    await expect(problems).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Choose files')).toBeInViewport({ ratio: 1 });
  }
  // The births of the site are still there, and so is the way to another file.
  await expect(page.locator('.births tbody tr')).toHaveCount(library.clips.length);
  await input.setInputFiles([{ name: 'mine.csv', mimeType: 'text/csv', buffer: table }]);
  const mine = page.getByRole('link', { name: 'mine', exact: true });
  await expect(mine).toBeFocused();
  await expect(mine).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.births tbody tr')).toHaveCount(1);
  await expect(page.locator('.archive .state')).toBeInViewport({ ratio: 1 });
  await expect(problems).toBeHidden();
  await expect(page.getByLabel('Order').locator('option').first()).toHaveText('as you opened them');
  // The solid button leads to the file that was opened last, with its name, shortened if it is long.
  const go = page.locator('.archive .tools .solid').first();
  await expect(go).toHaveText('Go through mine');
  // A table that may have one row a second is read, and the page asks about its length.
  const counted = 'nr,belt,mother\n' + Array.from({ length: 1200 }, (_, i) => `${i},140,80\n`).join('');
  await input.setInputFiles([{ name: 'counted.csv', mimeType: 'text/csv', buffer: Buffer.from(counted) }]);
  await expect(problems).toHaveText(
    'counted.csv: Check that this recording is 5 minutes long, because the column “nr” rises by 1 in every row, and four rows were read as one second.',
  );
  await expect(problems).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.births tbody tr')).toHaveCount(2);
  // So is one without any time.
  const bare = 'belt,mother\n' + '140,80\n'.repeat(1200);
  await input.setInputFiles([{ name: 'bare.csv', mimeType: 'text/csv', buffer: Buffer.from(bare) }]);
  await expect(problems).toHaveText(
    'bare.csv: Check that this recording is 5 minutes long. The table has no times, so four rows were read as one second.',
  );
  await expect(problems).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.births tbody tr')).toHaveCount(3);
  await input.setInputFiles([
    { name: 'delivery-room-2-monday-night.csv', mimeType: 'text/csv', buffer: table.subarray(0, -14) },
  ]);
  await expect(go).toHaveText('Go through delivery-…-night');
  await go.click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('delivery-room-2-monday-night');
});

test('own file without the mother’s sensor: it says so, offers what it is unsure about, and claims no more', async ({
  page,
}) => {
  const clip = readdirSync(clips).find((f) => f.includes('0157'))!,
    alone = Buffer.from(readFileSync(new URL(clip, clips)));
  // Four bytes of header, then eight for every quarter of a second. Her pulse is in the fifth and sixth.
  for (let i = 4; i + 8 <= alone.length; i += 8) alone.writeUInt16LE(0, i + 4);
  await page.goto('/#review');
  await page
    .locator('#files')
    .setInputFiles([{ name: 'alone.fhrm', mimeType: 'application/octet-stream', buffer: alone }]);
  await expect(page.getByText(/recording read in \d+ seconds?, on this device/)).toBeVisible();
  await page.getByRole('link', { name: 'alone', exact: true }).click();
  await expect(page.getByText('The mother’s sensor was silent for most of this recording.')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Mother’s pulse no number.' })).toHaveCount(1);
  await expect(page.getByText(/^Moment \d+ of/)).toBeVisible();
  await page.keyboard.press('m');
  await expect(page.locator('.talk')).toContainText('My AI: possibly not the baby.');
  await expect(page.locator('.talk')).not.toContainText('likely not the baby');
});

test('own file without an electrode: the result is what the visitor decided, and nothing claims to have checked it', async ({
  page,
}) => {
  const clip = readdirSync(clips).find((f) => f.includes('0157'))!,
    bare = Buffer.from(readFileSync(new URL(clip, clips)));
  // The electrode is in the third and fourth byte of every quarter of a second.
  for (let i = 4; i + 8 <= bare.length; i += 8) bare.writeUInt16LE(0, i + 2);
  await page.goto('/#review');
  await page
    .locator('#files')
    .setInputFiles([{ name: 'bare.fhrm', mimeType: 'application/octet-stream', buffer: bare }]);
  await page.getByRole('link', { name: 'bare', exact: true }).click();
  await expect(page.getByText(/^Moment 1 of 11/)).toBeVisible();
  const unchecked = page.getByText(
      'The recording has no electrode signal, so nothing here was checked against the baby’s own heart.',
    ),
    result = page.locator('.sheet .danger');
  await expect(unchecked).toBeVisible();
  await expect(result).toBeHidden();
  // What only the electrode can know is not claimed for the AI, and nothing is explained that this record does not hold.
  await expect(
    page.getByText(
      'Whether the screen hid a slow heart is shown by an electrode on the baby’s head. This recording has none.',
    ),
  ).toBeVisible();
  await expect(page.locator('.sheet .notes')).not.toContainText('Hidden slow heart');
  await expect(page.getByText(/^Outside the listed moments the AI flagged/)).toBeVisible();
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(result).toHaveText(
    /^In one moment you decided that the number was the mother’s: 22\sseconds at 30:11 into the recording\.$/,
  );
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(result).toHaveText(
    /^In 2 moments you decided that the number was the mother’s: 1\smin\s9\ss together, the longest 47\sseconds at 32:41 into the recording\.$/,
  );
  // Any other answer takes the moment out again.
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  // The AI has answered by now, so the first answer has to stay in the record although no electrode checked it.
  await expect(page.locator('.talk')).toContainText(
    'You have seen the AI’s answer. Your first answer stays in the record.',
  );
  await page.getByRole('button', { name: /^I can’t tell/ }).click();
  await expect(result).toHaveText(/^In one moment/);
  await expect(page.locator('.sheet tr').filter({ hasText: 'at first the mother’s' })).toContainText(
    'can’t tell, at first the mother’s',
  );
  await expect(unchecked).toBeVisible();
});

test('own files: two births with one name keep their own reviews, and the way back stays open', async ({
  page,
}) => {
  await page.goto('/#review');
  const input = page.locator('#files'),
    rows = page.locator('.births tbody tr');
  // Two different births, exported under the same name and with the same length. The belt reads the mother in the middle.
  const birth = (baby: number, mother: number) => ({
    name: 'good.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'belt,mother\n' +
        `${baby},${mother}\n`.repeat(4 * 400) +
        `${mother},${mother}\n`.repeat(4 * 120) +
        `${baby},${mother}\n`.repeat(4 * 380),
    ),
  });
  await input.setInputFiles([birth(140, 80)]);
  await expect(rows).toHaveCount(1);
  await input.setInputFiles([birth(150, 95)]);
  await expect(rows).toHaveCount(2);
  await input.setInputFiles([birth(140, 80)]);
  await expect(rows).toHaveCount(2); // the same file again is the same recording
  await expect(page.getByText('These are your recordings.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'good', exact: true }).click();
  await page.getByLabel('Case number').fill('A-17');
  await expect(page.getByLabel('Case number')).toHaveValue('A-17');
  await page.getByRole('link', { name: 'All your recordings' }).click();
  await page.getByRole('link', { name: 'good (2)', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('good (2)');
  await expect(page.getByLabel('Case number')).toHaveValue('');
  await page.getByRole('link', { name: 'All your recordings' }).click();
  await page.getByRole('button', { name: 'Show the 11 public births' }).click();
  await expect(rows).toHaveCount(11);
  await page.getByRole('button', { name: 'Show your 2 recordings' }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Remove good (2) from the list' }).click();
  await expect(rows).toHaveCount(1);
  // After a reload the file itself is gone, and the page says how to go on.
  await page.getByRole('link', { name: 'good', exact: true }).click();
  await expect(page.getByLabel('Case number')).toHaveValue('A-17');
  await page.reload();
  await expect(
    page.getByText('To go on with the review of “good”, open the file again.', { exact: false }),
  ).toBeVisible();
  await input.setInputFiles([birth(140, 80)]);
  await page.getByRole('link', { name: 'good', exact: true }).click();
  await expect(page.getByLabel('Case number')).toHaveValue('A-17');
});

test('evidence: the numbers on the page are the stored ones', async ({ page }) => {
  await page.goto('/#evidence');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'My AI found almost twice as many of the monitor’s wrong minutes as a simulated alarm.',
  );
  await expect(page.locator('.all-wrong')).toContainText('58%');
  await expect(page.locator('.all-wrong')).toContainText('31%');
  const { events, all } = stats,
    [alarm, reminded, ai] = Object.keys(events),
    share = (v: number) => `${(v * 100).toFixed(1)}%`,
    came = onTest['locked births, when the answer to a caught stretch came'],
    hidden = onTest['locked births, a normal number over a slow heart'],
    normal = onTest['locked births, wrong seconds by the number on the screen']['110 or more'],
    whole = (v: number) => `${Math.round(v * 100)}%`;
  // The first screen: what it finds, how often it is wrong, where it struggles. Every number comes from the stored files.
  const [same] = stats.same_false_flags,
    minutes = Math.round(same.wrong_minutes),
    { all: every50, 'under 5%': quiet } = onTest['locked births, moments on the list'];
  expect(stats.births).toBe(50);
  await expect(page.locator('.evidence .lede')).toHaveText(
    `Tested once, on ${stats.births} birth recordings it had never seen. A sensor on the baby’s head (electrode) showed what was true. For ${minutes} minutes the monitor was wrong.`,
  );
  await expect(page.locator('.claims h2')).toHaveText([
    `By mistake it flags about ${Math.round(same.false_flag * 60)} seconds in every minute the monitor was right.`,
    `Where the monitor was almost always right, most of my AI’s hints were false: ${quiet.checked - quiet.real} of ${quiet.checked}.`,
    'The alarm misses more, but where the two hearts differ, it hardly ever rings by mistake.',
  ]);
  await expect(page.locator('.claims p')).toHaveText([
    `That is ${share(same.false_flag)}, as many as the simulated alarm. On this site my AI is set to ask more often: it finds ${whole(all.rates[ai].caught)}, flags ${share(all.rates[ai].false_flag)} by mistake and says “can’t tell” in ${whole(all.rates[ai].right_doubted)}. The electrode could check ${every50.checked} moments of its list: ${every50.real} were real, about two in three.`,
    `These are the ${quiet.births} births with under 5% of the checked time wrong. In the others ${every50.real - quiet.real} of ${every50.checked - quiet.checked} were real. So it looks back, where a person has time to check each hint, and is not yet a live alarm.`,
    '97% of its false flags are seconds when both hearts beat almost equally fast. Leave those out, and it finds its 31% with 33 false seconds. My AI needs 170 to find as much.',
  ]);
  // The fractions in words are the nearest ones, and no birth was counted twice or left out of "the other births".
  expect(Math.abs(every50.real / every50.checked - 2 / 3)).toBeLessThan(0.05);
  expect(Math.abs(quiet.real / quiet.checked - 1 / 5)).toBeLessThan(0.025);
  const { '5 to 30%': some, '30% or more': much } = onTest['locked births, moments on the list'];
  expect([every50.real - quiet.real, every50.checked - quiet.checked]).toEqual([
    some.real + much.real,
    some.checked + much.checked,
  ]);
  await expect(page.locator('.claims + .under')).toContainText(
    'It runs in this browser and is no language model.',
  );
  // Three more pairs of numbers head their lines, each with what it means and what it costs.
  await expect(page.locator('#part-live summary')).toHaveText(
    `As set on this site, my AI caught ${events[ai].caught} of ${events[ai].events} wrong stretches of 15 seconds or more, the simulated alarm ${events[alarm].caught}`,
  );
  await expect(page.locator('#part-live p').first()).toHaveText(
    `This setting flags ${share(all.rates[ai].false_flag)} of the correct seconds by mistake, the alarm ${share(all.rates[alarm].false_flag)}. A stretch counts as caught with 5 flagged seconds in a row. The list of the review is stricter: as a rule it needs 15. So some stretches that count here are not on it.`,
  );
  await expect(page.locator('#part-passed summary')).toHaveText(
    `The most dangerous seconds, when the screen hid a slow heart: as set on this site, my AI flagged ${whole(hidden[ai].flagged)}, the simulated alarm ${whole(hidden[alarm].flagged)}`,
  );
  await expect(page.locator('#part-passed')).toContainText(
    `My AI let ${whole(hidden[ai].passed)} pass without a question, the alarm ${whole(hidden[alarm].passed)}, or ${whole(hidden[reminded].passed)} if it also reports a silent sensor. In the other ${whole(hidden[ai].cannot_tell)} my AI said “can’t tell”.`,
  );
  await expect(page.locator('#part-low summary')).toHaveText(
    `Wrong numbers that don’t look slow, 110 or more: my AI found ${whole(normal.model_caught)}, the simulated alarm ${whole(normal.alarm_caught)}`,
  );
  // What was counted afterwards is the same result, taken apart: the parts say the same as the one scoring.
  for (const who of [alarm, reminded, ai])
    expect(hidden[who].passed, who).toBeCloseTo(all.rates[who].danger_missed, 6);
  // The AI first, the alarm second.
  await expect(page.locator('.all-wrong .lane p')).toHaveText([
    `58%My AI found ${Math.round(same.wrong_minutes * same.model_caught)} of the ${minutes} wrong minutes.`,
    `31%A simulated monitor alarm found ${Math.round(same.wrong_minutes * same.alarm_caught)}.`,
  ]);
  // The stronger opponents were run on the test births too, later and outside the plan.
  await expect(page.locator('#part-opponents p').first()).toContainText(
    'Both ran on the 50 test births after my AI had been scored, outside the plan, with settings picked on the design births. If the births are drawn again at random, my AI’s lead over the trees lies between -2 and 18 points, over that alarm between 12 and 29 points.',
  );
  // Two results that speak against my AI's margin and its silence: a rule that may look far ahead, and what happened to the dangerous seconds.
  const ahead = opponents.looking_both_ways.same_false_flags[0].caught;
  await expect(
    page.locator('#part-opponents tr').filter({ hasText: 'A rule that looks 5 minutes ahead and back' }),
  ).toContainText(`${Math.round(ahead['Rule that looks both ways'] * 100)}%`);
  await expect(page.locator('#part-passed')).toContainText(
    'On those, my AI flagged 39% of such seconds, said “can’t tell” in 49% and let 12% pass.',
  );
  await expect(page.locator('#part-test .facts')).toContainText(
    `A small neural network with ${parameters.toLocaleString('en-GB')} parameters, trained from scratch for this one question. It runs in your browser, and no recording leaves the computer.`,
  );
  const fresh = came['after 30 seconds without a wrong number'];
  await expect(page.locator('#part-live p').nth(1)).toContainText(
    `My AI caught ${events[ai].fresh_caught} of them, half of those ${events[ai].fresh_caught} after ${came.shortest_delay_s} seconds. That is the shortest delay possible here: a first flag takes 19 seconds, and a catch needs 5 flagged seconds in a row. When a mix-up is over sooner, the answer comes after its end. This was so in ${fresh.answered_after_the_end} of the ${fresh.caught} it caught.`,
  );
  await expect(page.locator('footer').getByRole('link', { name: 'Source code on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/sebastiandrazsky/whose-heartbeat',
  );
  const near = (births: string) => `${Math.round(counts[births].wrong_seconds_near_the_mother * 100)}%`;
  await expect(page.locator('.evidence')).toContainText(
    `This was so in ${near('design births')} of the wrong seconds there, and in ${near('locked births')} on the 50 test births.`,
  );
  const checked = page.locator('#part-test .facts');
  await expect(checked).toContainText(
    `(${Math.round(counts['locked births'].false_alarms_with_both_hearts_alike * 100)}% on the 50 test births)`,
  );
  // Births with few wrong numbers, and how many moments on the list are real there. The top of the page says it in short, this line in full.
  const lists = ordinary['design births, moments on the list'],
    [few, every] = [lists['under 5%'], lists.all],
    listed = onTest['locked births, moments on the list'],
    calm = listed['under 5%'],
    rare = ordinary['locked births']['under 5%'],
    five = ordinary['locked births, up to 5% false flags'],
    clear = onTest['locked births, without seconds with both hearts alike'],
    gap = ordinary['design births, close to a line across a gap in her pulse'],
    pct = (v: number) => `${Math.round(v * 100)}%`;
  // What "found" and "caught" count, beside the numbers they belong to.
  const { 'under 110': low, '110 or more': high } =
    onTest['locked births, wrong seconds by the number on the screen'];
  await expect(checked).toContainText(
    'Every wrong second that was flagged, also one with a number under 110. There the site never says “not the baby”, it asks whose number it is.',
  );
  await expect(checked).toContainText(
    `Five flagged seconds in a row, in the finished recording. If the wrong stretch is shorter than ${came.shortest_delay_s} seconds, my AI’s answer comes after its end.`,
  );
  await expect(page.locator('#part-low')).toContainText(
    'With the settings of this site my AI suspected the mother in 11% of those seconds, the alarm in 11%. In another 51% it said “can’t tell”, and 38% passed without a question.',
  );
  await expect(page.locator('#part-low')).toContainText(
    `Both raised equally many false flags. These numbers are the hardest to see, and they make up ${pct(high.share_of_all_the_model_caught)} of everything my AI found. ${pct(low.share_of_wrong)} of the wrong seconds showed a low number instead, under 110. Of those my AI found ${pct(low.model_caught)}, the alarm ${pct(low.alarm_caught)}.`,
  );
  const { '5 to 30%': middle, '30% or more': most } = ordinary['locked births'];
  await expect(page.locator('#part-few summary')).toHaveText(
    `The result differs from birth to birth: my AI found ${pct(most.model_caught)} where the monitor was wrong most often, ${pct(rare.model_caught)} where it hardly ever was`,
  );
  await expect(page.locator('#part-few p')).toHaveText([
    `Here too both raise equally many false flags over all 50 births, as in the picture at the top. In the ${most.births} births in which 30% or more of the checked seconds were wrong, my AI found ${pct(most.model_caught)} and the simulated alarm ${pct(most.alarm_caught)}, and they flagged ${share(most.model_false)} and ${share(most.alarm_false)} of the correct ones by mistake. These births hold ${pct(most.share_of_all_the_model_caught)} of all the seconds my AI found. In the ${middle.births} births with 5 to 30% it was ${pct(middle.model_caught)} against ${pct(middle.alarm_caught)}. In the ${rare.births} births with under 5% it was ${pct(rare.model_caught)} against ${pct(rare.alarm_caught)}, with ${share(rare.model_false)} and ${share(rare.alarm_false)} of the correct ones flagged.`,
    `The list uses the settings of this site. A listed moment counts as real if the screen was wrong for at least half of the checked time. In the ${calm.births} births with under 5% the list held ${calm.moments} moments in ${Math.round(calm.hours)} hours. The electrode could check ${calm.checked}, ${calm.real} were real, and in ${calm.never_wrong} the screen was not wrong for a single second. The review first leaves out what was found while the mother’s sensor was silent. Without those moments it was ${listed.all.with_her_sensor.real} of ${listed.all.with_her_sensor.checked} in all births, and ${calm.with_her_sensor.real} of ${calm.with_her_sensor.checked} in these. On the ${every.births} design births it was ${every.real} of ${every.checked}, and ${few.real} of ${few.checked} where so few numbers were wrong.`,
  ]);
  const row = page.locator('tr', { hasText: 'With more false flags allowed' });
  await expect(row).toContainText(`${five.alarm_tolerance} beats`);
  await expect(row.locator('strong')).toHaveText([pct(five.alarm_caught), pct(five.model_caught)]);
  await expect(checked).toContainText(
    `Without such seconds the alarm is wrong in ${clear.alarm_false_seconds} of ${clear.right_seconds.toLocaleString('en-GB')} correct seconds and finds ${pct(clear.alarm_caught)} of the wrong ones. With as few false flags my AI finds ${pct(clear.model_caught_at_the_alarms_share)}, with ${clear.model_false_seconds_for_as_much} as many as the alarm, and at 1% false flags ${pct(clear.model_caught_at_one_percent)}.`,
  );
  // What lies in the gaps of her pulse is part of the last row, and its price stands beside it.
  const pulse = page.locator('#part-gain');
  await expect(pulse.locator('summary')).toHaveText(
    'Where the lead comes from: in 50% of the wrong seconds the mother’s sensor gave no number',
  );
  await expect(pulse.locator('tr').last()).toContainText('Her sensor gives no number');
  await expect(pulse).toContainText(
    `Part of the last row: in ${pct(gap.share_of_wrong)} of the wrong seconds of these 25 births her sensor had dropped out for up to five minutes, and the screen stayed within 10 beats of a straight line across that gap in her pulse. The line is only an estimate, but there the simulated alarm can’t ring and my AI found ${pct(gap.model_caught)}. My AI also flagged ${pct(gap.model_false)} of the correct seconds that lay as close to the line, against ${share(gain.false_flag)} of all.`,
  );
  await expect(page.locator('.evidence')).toContainText(
    'It is already set where the mother’s sensor was silent for most of the recording.',
  );
  await page.getByRole('link', { name: 'Judge four more moments yourself' }).click();
  await expect(page.getByRole('heading', { name: 'Whose heartbeat is on that screen?' })).toBeVisible();
});

test('evidence: what stays open is short and names the limits, the rest says its result in a closed line', async ({
  page,
  isMobile,
}) => {
  await page.goto('/#evidence');
  await expect(page.locator('.all-wrong')).toBeVisible();
  // What was tested and who the judge was comes before the first percentage.
  const all = (await page.locator('.evidence').innerText()).replace(/\s+/g, ' ');
  expect(
    all.indexOf(
      'Tested once, on 50 birth recordings it had never seen. A sensor on the baby’s head (electrode) showed what was true.',
    ),
  ).toBeLessThan(all.indexOf('%'));
  expect(all.split(' ').filter((t) => /[\p{L}\p{N}]/u.test(t)).length).toBeLessThan(700);
  // On a laptop the result and both statements after it stand on the first screen, on a phone the result and the next one.
  await expect(page.locator('.lane').last()).toBeInViewport({ ratio: 1 });
  for (const text of await page
    .locator(isMobile ? '.claims h2 >> nth=0' : '.claims section:not(:last-child) :is(h2, p)')
    .all())
    await expect(text).toBeInViewport({ ratio: 1 });
  const pct = (v: number) => `${Math.round(v * 100)}%`,
    faults = page.locator('.faults');
  for (const said of [
    'One hospital, one make of monitor.',
    'No midwife or obstetrician has tested it yet.',
    'A medical doctor from another field wrote down what this site was missing, and I changed each point. That was feedback, not a test. Next comes a case review with midwives and doctors',
    'It learned from recordings I test on, so it must be trained again without them.',
  ])
    await expect(faults).toContainText(said);
  // From here the way goes on to a birth.
  await expect(page.getByRole('link', { name: 'Go through a birth yourself' })).toHaveAttribute(
    'href',
    '#review',
  );
  const lines = page.locator('.fold');
  await expect(lines).toHaveCount(13);
  await expect(page.locator('.fold[open]')).toHaveCount(0);
  await expect(page.locator('#part-harm summary')).toHaveText(
    'The mix-up is common: one hospital found it at least once in 55% of 1,313 recordings',
  );
  const { caught } = onTestOthers.same_false_flags[0];
  await expect(page.locator('#part-opponents summary')).toHaveText(
    `Of the methods I built, my AI found the most on the test births: ${pct(caught['This model'])}, boosted trees ${pct(caught['Decision trees'])}, the best alarm rule ${pct(caught['Patient rule'])}`,
  );
  // Closed text is only skipped, not taken away. That is what lets the browser's own search find it and open the line.
  expect(
    await lines.evaluateAll((all) =>
      all.map((e) => {
        const { display, contentVisibility } = getComputedStyle(e, '::details-content');
        return `${display} ${contentVisibility}`;
      }),
    ),
  ).toEqual(Array(13).fill('block hidden'));
});

test('evidence: a closed line opens by keyboard, by a link and by its address', async ({ page }) => {
  await page.goto('/#evidence');
  const line = (part: string) => page.locator(`#part-${part}`),
    head = (part: string) => line(part).locator('summary');
  await head('births').focus();
  await page.keyboard.press('Enter');
  await expect(line('births').getByRole('table')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(head('few')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(head('marks')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(line('marks').getByRole('table')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(line('marks').getByRole('table')).toBeHidden();
  // Every link to a line has a line to open.
  const links = await page
    .locator('.evidence a[href^="#evidence?part="]')
    .evaluateAll((all) => all.map((a) => a.getAttribute('href')!.split('=')[1]));
  expect(links.length).toBeGreaterThan(1);
  for (const part of links) await expect(line(part)).toHaveCount(1);
  const compare = page.getByRole('link', { name: 'Its figures and mine' });
  await compare.click();
  await expect(page).toHaveURL(/#evidence\?part=lille$/);
  await expect(line('lille').locator('p').first()).toBeInViewport();
  await expect(head('lille')).toBeFocused();
  // Closed again by hand, the same link still opens it.
  await head('lille').click();
  await expect(line('lille')).not.toHaveAttribute('open');
  await compare.click();
  await expect(line('lille')).toHaveAttribute('open');
  await expect(head('lille')).toBeInViewport();
  // The way back keeps what the visitor opened, and leads to where the link was.
  await page.goBack();
  await expect(page).toHaveURL(/#evidence$/);
  await expect(compare).toBeInViewport();
  await expect(line('births')).toHaveAttribute('open');
  // The menu leads to a fresh page.
  await page.goForward();
  await expect(head('lille')).toBeInViewport();
  await page.getByRole('link', { name: 'Evidence', exact: true }).click();
  await expect(page).toHaveURL(/#evidence$/);
  await expect(page.locator('.fold[open]')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  // A direct load with the address, and one with a line that does not exist.
  await page.goto('about:blank');
  await page.goto('/#evidence?part=opponents');
  await expect(line('opponents').getByRole('table')).toBeVisible();
  await expect(head('opponents')).toBeInViewport();
  await expect(head('opponents')).toBeFocused();
  await page.goto('about:blank');
  await page.goto('/#evidence?part=nothing');
  await expect(page.locator('.all-wrong')).toBeVisible();
  await expect(page.locator('.fold[open]')).toHaveCount(0);
});

test('evidence: with every line open, no table and no picture runs out of the page', async ({ page }) => {
  for (const width of [0, 320, 768, 1024]) {
    if (width) await page.setViewportSize({ width, height: 800 });
    await page.goto('/#evidence');
    await expect(page.locator('.all-wrong')).toBeVisible();
    const out = await page.evaluate(() => {
      for (const d of document.querySelectorAll<HTMLDetailsElement>('.fold')) d.open = true;
      return [...document.querySelectorAll('.evidence *')]
        .filter((e) => !e.closest('.unseen, .compare thead'))
        .filter((e) => {
          const { left, right, width } = e.getBoundingClientRect();
          return width > 0 && (left < 0 || right > document.documentElement.clientWidth + 0.5);
        })
        .map((e) => `${e.tagName} ${e.className} ${e.textContent!.slice(0, 40)}`);
    });
    expect(out, `at ${width || 'the usual width'}`).toEqual([]);
  }
});

test('a failed load says so and can be tried again', async ({ page }) => {
  await page.route('**/data/library.json', (r) => r.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'This page did not load.' })).toBeVisible();
  await page.unroute('**/data/library.json');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(
    page.getByRole('heading', { name: 'Two hearts beat here. Which one is the baby’s?' }),
  ).toBeVisible();
});

test('reduced motion and a 320 pixel screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 640 });
  for (const hash of ['', '#review', '#review?birth=DopMHRTrain0157', '#evidence']) {
    await page.goto(`/${hash}`);
    await expect(page.locator('main h1:visible').first()).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
  await page.goto('/');
  await page.getByRole('button', { name: 'Just show me' }).click();
  await expect(page.getByRole('button', { name: 'Play it second by second' })).toBeVisible({ timeout: 1500 });
});

test('the match: whoever slides the piece to its place, or lets the page try every position, sees the same two hearts', async ({
  page,
}) => {
  const { belts, electrodes, births, position } = library.match,
    piece = page.getByRole('slider', { name: 'Where the blue piece lies in the birth' }),
    said = page.locator('.match .fit'),
    title = page.getByRole('heading', { level: 1 });
  await page.goto('/#match');
  await expect(title).toHaveText('Two files, one birth. Where do they fit?');
  await expect(page.locator('.match .split')).toContainText(
    `${belts} files from monitors and ${electrodes} from electrodes`,
  );
  await expect(page.getByRole('heading', { name: `${births} births have both sensors now.` })).toBeVisible();
  // In a wrong place hardly anything is the same, and nothing of the answer stands there yet.
  await expect(said).toHaveText(/^\d% of the [\d,]+ contraction values are the same here\.$/);
  await expect(page.locator('.match .lens')).not.toContainText('61');
  await page.getByRole('button', { name: 'Try every position' }).click();
  await expect(title).toHaveText('Same contractions, same birth.');
  await expect(page.locator('.match .lede')).toContainText(/^Here 100% of the [\d,]+ contraction values/);
  // It is the second of the first page: 137 on the monitor, 61 at the baby's head.
  await expect(page.locator('.match .lens text.n')).toHaveText(['137monitor', '61baby']);
  // The slider moves in whole seconds, so it stands within one second of the place.
  expect(Math.abs(Number(await piece.inputValue()) - position)).toBeLessThanOrEqual(4);
  // By hand, close to the right place: letting go there is enough.
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(title).toHaveText('Two files, one birth. Where do they fit?');
  await expect(page.locator('.match .lede')).toContainText('Slide the blue piece until its curve fits.');
  await piece.fill(String(position - (position % 4) + 40));
  await piece.dispatchEvent('change');
  await expect(title).toHaveText('Same contractions, same birth.');
  await expect(page.getByRole('link', { name: 'See what this made possible' })).toBeVisible();
});

test('the match: far from the right place nothing snaps, and the first page and the evidence lead there', async ({
  page,
}) => {
  await page.goto('/#match');
  const piece = page.getByRole('slider', { name: 'Where the blue piece lies in the birth' });
  await expect(page.locator('.match .fit')).toContainText('are the same here');
  await piece.fill('8000');
  await piece.dispatchEvent('change');
  await page.waitForTimeout(600);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Two files, one birth. Where do they fit?',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Just show me' }).click();
  await page.getByRole('link', { name: 'Put them together yourself' }).click();
  await expect(page).toHaveURL(/#match$/);
  await page.goto('/#evidence');
  await page.locator('#part-test summary').click();
  await page.getByRole('link', { name: 'How I matched the files' }).click();
  await expect(page).toHaveURL(/#match$/);
});

// Spot it yourself: the clues of the first birth, three more births to judge, one nobody can check, and what the AI goes by.
const PRACTICE = [
  { press: 'The mother’s', says: 'Right. It was most likely the mother’s.', then: 'Next birth' },
  { press: 'The mother’s', says: 'No. This really was the baby.', then: 'Next birth' },
  {
    press: 'I can’t tell',
    says: 'You were right to doubt it. The number was wrong.',
    then: 'And without an electrode?',
  },
];
test('spot it yourself: from the first answer through three births to one without an electrode', async ({
  page,
}) => {
  await page.goto('/');
  await took(page).click();
  await page.getByRole('link', { name: 'Could you have noticed?' }).click();
  await expect(page.getByRole('heading', { name: 'Three things gave it away.' })).toBeVisible();
  await expect(page.locator('.clues li')).toHaveCount(3);
  // The electrode is no clue: whoever watches a birth without one can't see it.
  await expect(page.locator('.curves path.baby')).toHaveCount(0);
  await page.getByRole('link', { name: 'Now try another birth' }).click();
  for (const { press, says: told, then } of PRACTICE) {
    await expect(
      page.getByRole('heading', { name: 'Whose heartbeat is the monitor showing?' }),
    ).toBeVisible();
    // Nothing gives the answer away before the decision.
    await expect(page.locator('.curves path.baby')).toHaveCount(0);
    await expect(page.locator('.curves')).not.toContainText(/electrode|My AI|larm/);
    await page.getByRole('button', { name: press, exact: true }).click();
    await expect(page.getByRole('heading', { name: told })).toBeVisible();
    await expect(page.locator('.curves path.baby')).toHaveCount(1);
    await expect(page.locator('.noticed')).toContainText(/^In the shaded part my AI (flagged|had no doubt)/);
    await page.getByRole('link', { name: then }).click();
  }
  await expect(page.getByRole('heading', { name: 'Here no electrode can tell you.' })).toBeVisible();
  await expect(page.locator('.spot')).toContainText('My AI doubts it in 94 of the 97 shaded seconds');
  await page.getByRole('link', { name: 'What does my AI go by?' }).click();
  await expect(page.getByRole('heading', { name: /Take a sensor away/ })).toBeVisible();
});

test('spot it yourself: an answer stays when someone comes back to it, and the way back goes step by step', async ({
  page,
}) => {
  await page.goto('/#spot?step=1');
  await page.getByRole('button', { name: 'The baby’s', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'It was most likely the mother’s.' })).toBeVisible();
  await page.getByRole('link', { name: 'Next birth' }).click();
  await expect(page).toHaveURL(/#spot\?step=2$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'It was most likely the mother’s.' })).toBeVisible();
  await page.goBack();
});

test('take a sensor away: the answer changes with the mother’s pulse and the contractions, never with the electrode', async ({
  page,
}) => {
  await page.goto('/#spot?step=5');
  const n = page.locator('.score .n'),
    flip = (name: string) => page.getByRole('switch', { name }).click();
  await expect(n).toHaveText('29');
  await flip('The baby’s electrode');
  await expect(page.locator('.finding')).toContainText('Nothing changes.');
  await expect(n).toHaveText('29');
  await flip('The baby’s electrode');
  await flip('The contractions');
  await expect(n).toHaveText('10');
  await flip('The contractions');
  await flip('The mother’s pulse');
  await expect(page.locator('.score')).toHaveText('31 of the 31 shaded seconds where my AI is unsure');
  await expect(page.locator('.finding')).toContainText('the network still suspects 30 of the 31 seconds');
  // One half minute is no rule, so the page says beside it what holds for all the design births.
  await expect(page.locator('.overall')).toContainText('her pulse matters most');
  await flip('The mother’s pulse');
  await expect(n).toHaveText('29');
});

test('spot it yourself: every step fits every window, also a narrow phone', async ({ page, isMobile }) => {
  for (const [width, height] of isMobile
    ? [
        [390, 844],
        [360, 740],
        [320, 640],
      ]
    : [
        [1440, 900],
        [1024, 768],
        [820, 1180],
      ]) {
    await page.setViewportSize({ width, height });
    for (let step = 0; step <= 5; step++) {
      const at = `step ${step}, ${width} by ${height}`;
      await page.goto('about:blank');
      await page.goto(`/#spot?step=${step}`);
      await expect(page.locator('.curves text').first(), at).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        at,
      ).toBeLessThanOrEqual(0);
      // Every page of the site can be reached from the menu without scrolling sideways.
      for (const a of await page.locator('.top nav a').all())
        await expect(a, at).toBeInViewport({ ratio: 1 });
      // No name of a curve leaves the picture.
      expect(
        await page.locator('.curves').evaluate((e) => {
          const box = e.getBoundingClientRect();
          return [...e.querySelectorAll('text')]
            .filter((t) => {
              const r = t.getBoundingClientRect();
              return r.right > innerWidth + 0.5 || r.left < -0.5 || r.bottom > box.bottom + 1;
            })
            .map((t) => t.textContent);
        }),
        at,
      ).toEqual([]);
    }
  }
});

test('the review says how a moment could be noticed and what staff do, after the decision and not before', async ({
  page,
}) => {
  await page.goto('/#review?birth=DopMHRTrain0157');
  await expect(asks(page)).toBeVisible();
  await expect(page.locator('.hints')).toBeHidden();
  await expect(page.locator('.intro')).toContainText(
    'The second stage of labour, the last part, began at 1:47:',
  );
  await page.getByRole('button', { name: /^The mother’s/ }).click();
  await expect(page.locator('.hints')).toContainText('came back 28 beats higher');
  await expect(page.locator('.hints')).toContainText(
    'within 10 beats of the mother’s pulse in 23 of 29 seconds',
  );
  await expect(page.locator('.hints')).toContainText('Call an obstetrician or a senior midwife at once.');
});
