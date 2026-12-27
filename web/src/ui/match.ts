import { best, everyPosition, second } from '../core/match';
import { HOLD_SECONDS, HZ, lastNumber } from '../core/recording';
import type { Store } from '../core/store';
import { calm, h, run } from './dom';
import { showed } from './kept';
import { clock, hours, linePath, stretches, x, type Frame } from './plot';
import { pct } from './sum';
import { piece } from './whole';

/** Whoever lets go this close to the right place, in seconds, has seen where the curves fit. */
const NEAR = 40;
/** Beats a minute. Further apart, and the monitor was wrong: the rule of the test. */
const WRONG = 20;
/** Milliseconds for the way past every position, and in which the two hearts appear. */
const SWEEP = 2600,
  APPEAR = 1500;
const REPOSITORY = 'https://github.com/sebastiandrazsky/whose-heartbeat/blob/main/';
const many = (n: number) => Math.round(n).toLocaleString('en-GB');

/** Contractions as a line, one value a second: more would only make the path longer. */
function curve(toco: Float32Array, f: Frame, from: number, to: number, shift = 0): string {
  let d = '';
  const step = Math.max(1, Math.floor((f.to - f.from) / f.width));
  for (let t = Math.max(0, Math.ceil(from)); t < to && (t - shift) * HZ < toco.length; t += step) {
    if (t < shift) continue;
    const v = toco[Math.floor((t - shift) * HZ)];
    d += `${d ? 'L' : 'M'}${x(f, t).toFixed(1)} ${(((f.high - v) / (f.high - f.low)) * f.height).toFixed(1)}`;
  }
  return d;
}

/**
 * The page on which the visitor does by hand what `heartbeat.pair` did for all files: find the place of an electrode file in the recording of a birth.
 * Both files are the public ones. The place is not written anywhere on the page, it is worked out here.
 */
export async function matchView(root: HTMLElement, store: Store, signal: AbortSignal): Promise<void> {
  const { clip, belts, electrodes, births } = store.library.match,
    [birth, lost] = await Promise.all([store.recording(clip), store.lost()]);
  if (signal.aborted) return;
  const values = lost.toco.length,
    last = birth.toco.length - values,
    minutes = (r: { seconds: number }) => Math.round(r.seconds / 60),
    high = Math.max(...birth.toco) * 1.08,
    /** The moment of the first page. */ at = store.library.cases.find((c) => c.clip === clip)!.at;
  let position = Math.round(last * 0.12),
    /** How far the search has been drawn, in samples. */ tried = 0,
    found: { at: number; same: number; next: number } | null = null,
    /** 0: only the curves. 1: both hearts are on the screen. */ hearts = 0,
    busy = false;

  const ask = 'Two files, one birth. Where do they fit?',
    how =
      'The baby’s own sensor was published as a separate file, and I found no list that says which birth it belongs to. But both files recorded the same contractions. Slide the blue piece until its curve fits. It is the birth from the first page, and the match shows its electrode.',
    title = h('h1', {}, ask),
    lede = h('p', { class: 'lede' }, how);
  const strip = piece('svg', { 'aria-hidden': 'true' }),
    lens = piece('svg', { 'aria-hidden': 'true' }),
    slider = h('input', {
      type: 'range',
      min: 0,
      max: last,
      step: HZ,
      value: position,
      'aria-label': 'Where the blue piece lies in the birth',
    }),
    say = h('p', { class: 'fit', role: 'status' }),
    every = h('button', { type: 'button', class: 'solid' }, 'Try every position'),
    again = h('button', { type: 'button', class: 'plain', hidden: true }, 'Start again'),
    test = h('a', { class: 'solid', href: '#evidence', hidden: true }, 'See what this made possible');
  let fits: Float32Array | null = null,
    spent = 0;
  const search = everyPosition(birth.toco, lost.toco, signal).then((done) => {
    ({ fits, spent } = done);
  });

  const stripBox = h('div', { class: 'whole-file' }, strip, slider),
    lensBox = h('div', { class: 'lens' }, lens);

  function drawStrip(): void {
    const w = stripBox.clientWidth;
    if (!w) return;
    const tall = stripBox.clientHeight,
      row = w < 760 ? 34 : 40,
      foot = tall - row - 26,
      f: Frame = { from: 0, to: birth.seconds, low: 0, high, width: w, height: foot },
      width = (values / birth.toco.length) * w;
    stripBox.style.setProperty('--piece', `${width.toFixed(1)}px`);
    const g: Element[] = [
      piece('rect', { class: 'band', x: 0, y: 0, width: w, height: foot }),
      piece('path', { class: 'screen', d: curve(birth.toco, f, 0, birth.seconds) }),
      piece('path', {
        class: 'baby',
        d: curve(lost.toco, f, position / HZ, (position + values) / HZ, position / HZ),
      }),
    ];
    const low = tall - 3;
    g.push(piece('line', { class: 'rule', x1: 0, x2: w, y1: low, y2: low }));
    if (tried && fits) {
      // How well it fits, in a row of its own: every column shows its best position.
      let d = '';
      for (let c = 0; c < (tried / birth.toco.length) * w; c++) {
        let top = 0;
        for (
          let p = Math.floor((c / w) * birth.toco.length);
          p < Math.min(tried, fits.length, ((c + 1) / w) * birth.toco.length);
          p++
        )
          top = Math.max(top, fits[p]);
        d += `${d ? 'L' : 'M'}${c} ${(low - top * (row - 8)).toFixed(1)}`;
      }
      g.push(piece('path', { class: 'fits', d }));
      if (found)
        g.push(
          piece(
            'text',
            { class: 'words', x: x(f, found.at / HZ) - 9, y: low - row / 2 + 6, 'text-anchor': 'end' },
            `${pct(found.same)} the same here`,
          ),
        );
    }
    for (let t = 0; t < birth.seconds; t += 1800)
      g.push(piece('text', { x: x(f, t), y: foot + 19, 'text-anchor': t ? 'middle' : 'start' }, hours(t)));
    strip.setAttribute('viewBox', `0 0 ${w} ${tall}`);
    strip.replaceChildren(...g);
  }

  function drawLens(): void {
    const w = lensBox.clientWidth;
    if (!w) return;
    const tall = lensBox.clientHeight,
      narrow = w < 760,
      from = position / HZ,
      to = (position + values) / HZ,
      // The hearts lie above, the contractions below.
      deep = narrow ? 84 : 104,
      top = tall - deep - 24,
      rate: Frame = { from, to, low: 40, high: 212, width: w, height: top - 24 },
      force: Frame = { from, to, low: 0, high, width: w, height: deep },
      yy = (v: number) => ((rate.high - v) / (rate.high - rate.low)) * rate.height,
      pen = from + (to - from) * hearts;
    const inner = piece('g', { transform: `translate(0 ${top})` });
    inner.append(
      piece('path', { class: 'baby', d: curve(lost.toco, force, from, to, from) }),
      piece('path', { class: 'screen', d: curve(birth.toco, force, from, to) }),
    );
    const g: Element[] = [
      piece('rect', { class: 'band', x: 0, y: yy(160), width: w, height: yy(110) - yy(160) }),
      piece('text', { x: 0, y: top - 6 }, 'Contractions'),
      inner,
    ];
    const monitor = piece('path', { class: 'screen', d: linePath(birth.belt, rate, from, to) });
    if (!hearts) g.push(monitor);
    else {
      const shifted = new Float32Array(birth.belt.length);
      shifted.set(lost.electrode, position);
      const gone = stretches(from, pen, (s) => {
        const [m, b] = [birth.belt, shifted].map((l) => lastNumber(l, s + 1, 1));
        return m > 0 && b > 0 && Math.abs(m - b) > WRONG;
      });
      for (const [a, z] of gone)
        g.push(
          piece('rect', {
            class: 'moment',
            x: x(rate, a),
            y: 0,
            width: Math.max(1.5, x(rate, z) - x(rate, a)),
            height: top - 24,
          }),
        );
      g.push(piece('path', { class: 'baby', d: linePath(shifted, rate, from, pen) }), monitor);
      if (pen > at) {
        const px = x(rate, at + 1),
          screen = Math.round(lastNumber(birth.belt, at + 1, HOLD_SECONDS)),
          baby = Math.round(lastNumber(shifted, at + 1, HOLD_SECONDS)),
          side = px > w * 0.6;
        g.push(piece('line', { class: 'cursor', x1: px, x2: px, y1: 0, y2: top - 24 }));
        const room = 168,
          half = narrow ? 17 : 22;
        // The monitor's number stands above the usual range, where no line runs: here the two lines part, and that must be seen.
        for (const [v, cls, words, mid] of [
          [screen, 'n screen', 'monitor', yy(160) - half],
          [baby, 'n baby', 'baby', yy(baby)],
        ] as const) {
          const t = piece('text', {
            // On a narrow screen the letters only push the lines aside where they stand. A whole patch would hide the baby's low numbers.
            class: narrow ? `${cls} halo` : cls,
            x: px + (side ? -12 : 12),
            y: mid + (narrow ? 8 : 11),
            'text-anchor': side ? 'end' : 'start',
          });
          t.append(document.createTextNode(String(v)));
          const name = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
          name.setAttribute('class', 'who');
          name.setAttribute('dx', '8');
          name.textContent = words;
          t.append(name);
          if (!narrow)
            g.push(
              piece('rect', {
                class: 'clear',
                x: side ? px - room : px + 2,
                y: mid - half,
                width: room - 2,
                height: 2 * half,
              }),
            );
          g.push(piece('circle', { class: cls, cx: px, cy: yy(v), r: 5 }), t);
        }
      }
    }
    lens.setAttribute('viewBox', `0 0 ${w} ${tall}`);
    lens.replaceChildren(...g);
  }
  const draw = () => {
    drawStrip();
    drawLens();
  };

  /** What stands under the picture while someone looks for the place. */
  function tell(): void {
    if (!fits) return;
    const same = fits[Math.min(position, fits.length - 1)];
    say.replaceChildren(
      h('b', {}, pct(same)),
      ` of the ${many(values)} contraction values are the same here.`,
    );
    slider.setAttribute(
      'aria-valuetext',
      `${clock(position / HZ)} into the birth, ${pct(same)} of the values are the same`,
    );
  }
  async function lock(): Promise<void> {
    if (found || !fits) return;
    const b = best(fits);
    found = { ...b, next: second(fits, b.at).same };
    slider.disabled = true;
    every.hidden = true;
    const start = position;
    await run(
      260,
      (p) => {
        position = Math.round(start + (b.at - start) * p);
        slider.value = String(position);
        draw();
      },
      signal,
    );
    if (signal.aborted) return;
    slider.setAttribute('aria-valuetext', `${clock(b.at / HZ)} into the birth, the place where it belongs`);
    title.textContent = 'Same contractions, same birth.';
    lede.textContent = `Here ${pct(b.same)} of the ${many(values)} contraction values are identical. Ten seconds away or more, it is never above ${pct(found.next)}. Now both hearts lie on one clock, and the baby’s sensor shows when the monitor was wrong.`;
    root.dataset.found = '';
    say.replaceChildren(
      `Shaded: monitor and baby are more than ${WRONG} beats apart. At `,
      h('b', {}, clock(at)),
      ' you see the second from the first page.',
    );
    again.hidden = false;
    test.hidden = false;
    showed(clip, Math.floor(b.at / HZ), Math.ceil((b.at + values) / HZ));
    await run(
      APPEAR,
      (p) => {
        hearts = p;
        drawLens();
      },
      signal,
    );
  }
  slider.addEventListener('input', () => {
    if (busy || found) return;
    position = Number(slider.value);
    draw();
    tell();
  });
  // Letting go near the right place is enough: the eye has matched the curves, the numbers do the rest.
  slider.addEventListener('change', () => {
    if (busy || found || !fits) return;
    if (Math.abs(position - best(fits).at) <= NEAR * HZ) void lock();
  });
  every.addEventListener('click', () => {
    if (busy || found) return;
    busy = true;
    every.setAttribute('aria-disabled', 'true');
    void search.then(async () => {
      if (signal.aborted || !fits) return;
      say.textContent = `${many(fits.length)} positions compared in ${spent < 1 ? spent.toFixed(1) : Math.round(spent)} seconds, on this device.`;
      await run(
        SWEEP,
        (p) => {
          tried = Math.round(p * fits!.length);
          position = Math.min(tried, last);
          slider.value = String(position);
          draw();
        },
        signal,
      );
      if (signal.aborted) return;
      if (!calm()) await new Promise((done) => setTimeout(done, 300));
      await lock();
    });
  });
  again.addEventListener('click', () => {
    found = null;
    busy = false;
    tried = 0;
    hearts = 0;
    position = Math.round(last * 0.12);
    slider.value = String(position);
    slider.disabled = false;
    every.hidden = false;
    every.removeAttribute('aria-disabled');
    again.hidden = true;
    test.hidden = true;
    delete root.dataset.found;
    title.textContent = ask;
    lede.textContent = how;
    tell();
    draw();
    slider.focus({ preventScroll: true });
  });

  root.replaceChildren(
    h(
      'article',
      { class: 'match part' },
      title,
      lede,
      h(
        'figure',
        {},
        h(
          'figcaption',
          {},
          h(
            'span',
            { class: 'file-name of-monitor' },
            `Monitor file: ${minutes(birth)} minutes of contractions`,
          ),
          h(
            'span',
            { class: 'file-name of-baby' },
            `Electrode file: ${minutes(lost)} minutes from somewhere in it`,
          ),
        ),
        stripBox,
        h(
          'p',
          { class: 'two-hearts' },
          'Heart rate in the same minutes, white: usual for a baby, 110 to 160',
        ),
        lensBox,
      ),
      h('div', { class: 'acts' }, every, test, again, say),
      h(
        'section',
        { class: 'split' },
        h('h2', {}, `${births} births have both sensors now.`),
        h(
          'div',
          {},
          h(
            'p',
            {},
            `I took ${many(belts)} files from monitors and ${many(electrodes)} from electrodes, published by the hospital in Lille, and compared them all the way you just did with one. In every pair I use, all contraction values are identical.`,
          ),
          h(
            'p',
            {},
            'So the baby’s own sensor could teach my AI, and then check it. The pairs are open, so anyone can test their own AI the same way.',
          ),
          h(
            'p',
            { class: 'links' },
            h(
              'a',
              { href: `${REPOSITORY}pipeline/heartbeat/pair.py`, rel: 'noreferrer' },
              'The code that finds them',
            ),
            h(
              'a',
              { href: `${REPOSITORY}benchmark/README.md`, rel: 'noreferrer' },
              'Test your own AI on them',
            ),
          ),
        ),
      ),
    ),
  );
  const watch = new ResizeObserver(draw);
  watch.observe(stripBox);
  signal.addEventListener('abort', () => watch.disconnect());
  draw();
  await search;
  if (!signal.aborted && !busy) tell();
}
