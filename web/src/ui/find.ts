import type { Session } from '../core/session';
import { Beat } from './beat';
import { calm, h, run } from './dom';
import type { Instrument } from './instrument';

type Heart = 'baby' | 'mother';
/** The heart someone took for the baby's, or null when they only had it shown. `astray`: the sensor lies on the other heart than the real one did. */
export interface Found {
  took: Heart | null;
  astray: boolean;
}

/** What stands above the sensor until someone has moved it. */
const SLIDE = 'The monitor’s sensor: slide it';

/** Where the two hearts lie, from 0 under the breast to 1 above the thigh, and how far from there the sensor hears them. This is made up. What the sensor hears there is recorded. */
const PLACE: Record<Heart, number> = { baby: 0.8, mother: 0.32 },
  REACH = 0.11,
  DRAW = 750;

const NS = 'http://www.w3.org/2000/svg';
const round = (x: number, middle: number, half: number, high: number, power: number) =>
    high * Math.max(0, 1 - ((x - middle) / half) ** 2) ** power,
  hill = (x: number, middle: number, wide: number, high: number) =>
    high * Math.exp(-(((x - middle) / wide) ** 2));
/** The outline of a mother lying on her back: breast, belly and thigh. The belly is 100 wide. */
const body = (x: number) =>
    2 *
    Math.log(
      Math.exp(1) +
        Math.exp(hill(x, -21, x < -21 ? 17 : 9, 14) / 2) +
        Math.exp(round(x, 50, 56, 40, 0.72) / 2) +
        Math.exp(hill(x, 158, 50, 16) / 2),
    ),
  NAVEL = 59,
  /** The middle of her head and its size, on the scale of the belly. */
  HEAD = { x: -58, r: 9.5 };
/** Her head from the side, with the nose up. */
const head = (zero: number, ground: number, unit: number): string => {
  let d = '';
  for (let a = 0; a < 360; a += 3) {
    const nose = 0.2 * Math.exp(-(((a - 82) / 9) ** 2)),
      far = HEAD.r * (1 + nose),
      x = HEAD.x + far * Math.cos((a * Math.PI) / 180),
      y = body(HEAD.x) + HEAD.r + far * Math.sin((a * Math.PI) / 180);
    d += `${d ? 'L' : 'M'}${(zero + x * unit).toFixed(1)} ${(ground - y * unit).toFixed(1)}`;
  }
  return `${d}Z`;
};

/**
 * Two hearts and one sensor. It starts where the belt was in this birth, on the mother's heart. At the other place it hears what the electrode recorded in the same seconds.
 * Both times the monitor says that this is the baby. The clock never moves.
 */
export function find(
  session: Session,
  plot: Instrument,
  at: number,
  flip: boolean,
  signal: AbortSignal,
  done: (f: Found) => void,
): { belly: HTMLElement; hands: HTMLElement; home: () => Promise<void>; tell: () => void } {
  const { belt, electrode } = session.recording,
    stop = (at + 1) * 4,
    place = (k: Heart) => (flip ? 1 - PLACE[k] : PLACE[k]),
    other = (k: Heart): Heart => (k === 'baby' ? 'mother' : 'baby');
  // The belt was silent before this stretch, which begins where a number came back. Only this stretch belongs to a place. It is drawn on a copy, because the AI reads the recording.
  let back = stop - 1;
  for (let i = stop - 1, quiet = 0; i >= 0 && quiet < 8; i--) {
    if (belt[i] > 0) {
      back = i;
      quiet = 0;
    } else quiet++;
  }
  const blank = belt.slice(0, stop).fill(0, back),
    heard = (k: Heart) => (k === 'baby' ? electrode : belt),
    level = (k: Heart) => session.at(at)[k === 'baby' ? 'baby' : 'screen'];

  const draw = (tag: string, cls: string) => {
      const e = document.createElementNS(NS, tag);
      e.setAttribute('class', cls);
      art.append(e);
      return e;
    },
    art = document.createElementNS(NS, 'svg');
  art.setAttribute('aria-hidden', 'true');
  const skin = draw('path', 'skin'),
    face = draw('path', 'skin'),
    ring = draw('circle', 'ring'),
    hers = draw('circle', 'hers'),
    his = draw('circle', 'his'),
    knob = draw('g', 'sensor'),
    halo = document.createElementNS(NS, 'circle'),
    dot = document.createElementNS(NS, 'circle'),
    grip = document.createElementNS(NS, 'path');
  knob.append(halo, dot, grip);
  halo.setAttribute('class', 'halo');
  const side = (k: Heart) => (place(k) < 0.5 ? 0 : 1),
    range = h('input', {
      type: 'range',
      class: 'unseen',
      min: 0,
      max: 1,
      step: 1,
      'aria-label': `${SLIDE} on the mother’s belly`,
    }),
    slide = h('span', { class: 'tag' }, SLIDE),
    hear = h('p', { class: 'unseen', role: 'status' });
  // Read aloud, the two names would run into one sentence. The text above the chart says who was who.
  const names = h(
      'div',
      { class: 'names', 'aria-hidden': 'true' },
      h('span', { class: 'tag blue' }, 'the baby'),
      h('span', { class: 'tag' }, 'most likely ', h('span', {}, 'the mother')),
    ),
    [babys, mothers] = names.children as unknown as HTMLElement[];
  names.hidden = true;
  const sound = h(
    'button',
    {
      type: 'button',
      class: 'plain',
      onclick: () => {
        beat.toggle();
        sound.textContent = beat.on ? 'Turn sound off' : 'Turn sound on';
        hint();
      },
    },
    'Turn sound on',
  );
  const hands = h(
      'div',
      { class: 'bar hands' },
      h('button', { type: 'button', class: 'solid', onclick: () => end(goal) }, 'That’s the baby'),
      h('button', { type: 'button', class: 'plain', onclick: () => end(null) }, 'Just show me'),
    ),
    // A word says what the line shows. On a phone her head and her legs lie outside the picture.
    whose = h('span', { class: 'whose', 'aria-hidden': 'true' }, 'the mother’s belly'),
    belly = h('div', { class: 'belly' }, art, range, slide, names, whose, sound, hear);

  let goal: Heart = 'mother',
    heart: Heart | null = goal,
    u = place(goal),
    since = -Infinity,
    frame = 0,
    trip = 0,
    over = false,
    touched = false;
  const near = () => (['baby', 'mother'] as const).find((k) => Math.abs(u - place(k)) < REACH) ?? null,
    nearest = (v: number): Heart =>
      Math.abs(v - place('baby')) < Math.abs(v - place('mother')) ? 'baby' : 'mother';
  const beat = new Beat(() => {
    if (!calm())
      ring.animate(
        [
          { transform: 'scale(1)', opacity: 0.5 },
          { transform: 'scale(1.9)', opacity: 0 },
        ],
        { duration: 380, easing: 'cubic-bezier(.23,1,.32,1)' },
      );
  }, signal);

  let wide = 0,
    tall = 0,
    unit = 1,
    zero = 0,
    size = 20;
  const X = (v: number) => zero + (4 + v * 92) * unit,
    Y = (v: number) => tall - 4 - body(4 + v * 92) * unit;
  function layout(): void {
    wide = belly.clientWidth;
    tall = belly.clientHeight;
    if (!wide) return;
    const narrow = wide < 760;
    unit = Math.min((tall - 52) / 41, (wide * 0.66) / 100);
    zero = wide * (narrow ? 0.54 : 0.46) - 50 * unit;
    size = narrow ? 22 : 26;
    let d = '';
    for (let p = 0; p <= wide; p += 2) {
      const x = (p - zero) / unit;
      d += `${p ? 'L' : 'M'}${p} ${(tall - 4 - (body(x) + hill(x, NAVEL, 1.6, 1.8)) * unit).toFixed(1)}`;
    }
    skin.setAttribute('d', d);
    // Her head, resting on the same line, so that the hills read as a mother lying on her back. A phone has no room for it.
    face.setAttribute('d', HEAD.x - HEAD.r > -zero / unit ? head(zero, tall - 4, unit) : '');
    for (const [e, k] of [
      [hers, 'mother'],
      [his, 'baby'],
    ] as const) {
      e.setAttribute('cx', String(X(place(k))));
      e.setAttribute('cy', String(Y(place(k))));
      e.setAttribute('r', String(size * 0.46));
    }
    for (const [e, k] of [
      [mothers, 'mother'],
      [babys, 'baby'],
    ] as const) {
      const left = place(k) < 0.5;
      e.classList.toggle('left', left);
      e.style.left = `${X(place(k)) + (left ? -1 : 1) * size * 0.75}px`;
      e.style.top = `${Y(place(k)) - 8}px`;
    }
    dot.setAttribute('r', String(size));
    halo.setAttribute('r', String(size + 6));
    ring.setAttribute('r', String(size));
    grip.setAttribute('d', 'M-6-5l-5 5 5 5M6-5l5 5-5 5');
    rest();
  }
  /** The sensor lies on the skin, wherever it is moved. */
  function rest(v = u): void {
    knob.setAttribute('transform', `translate(${X(v).toFixed(1)} ${Y(v).toFixed(1)})`);
    ring.setAttribute('cx', String(X(v)));
    ring.setAttribute('cy', String(Y(v)));
    slide.style.left = `${Math.max(16 + slide.offsetWidth / 2, Math.min(wide - 16 - slide.offsetWidth / 2, X(v)))}px`;
    slide.style.top = `${Y(v) - size - 10}px`;
  }

  /** What to do with the sensor: slide it, until someone has. With the sound on, hold it. */
  let moved = false;
  const hint = () => {
    slide.textContent = beat.on ? 'Hold the sensor to listen' : SLIDE;
    slide.hidden = moved && !beat.on;
    rest();
  };

  /** The line of the heart under the sensor runs up to the cursor. The number is the one the line has reached. */
  function step(now: number): void {
    if (over) return;
    const p = calm() ? 1 : Math.min(1, (now - since) / DRAW),
      to = back + Math.round(p * (stop - back)),
      line = blank.slice();
    let number = 0;
    if (heart) {
      const from = heard(heart);
      for (let i = back; i < to; i++) {
        line[i] = from[i];
        if (from[i] > 0) number = Math.round(from[i]);
      }
      for (let i = to; i < stop && !number; i++) number = Math.round(from[i]);
    }
    if (heart && p === 1) {
      hear.textContent = `${number} beats a minute. The monitor says this is the baby’s heart.`;
    }
    beat.follow(number);
    plot.set({ heard: { line, number, level: heart ? level(heart) : 0, full: !!heart && p === 1 } });
    if (heart && p < 1) frame = requestAnimationFrame(step);
  }
  /** What a screen reader says of the slider. It has to stand there with the key press, not after the sensor has arrived. */
  function speak(k: Heart): void {
    const from = heard(k);
    let i = stop - 1;
    while (i > back && !(from[i] > 0)) i--;
    range.setAttribute(
      'aria-valuetext',
      `${side(k) ? 'Right' : 'Left'} side, ${Math.round(from[i])} beats a minute`,
    );
  }
  function move(to: number): void {
    if (over) return;
    touched = true;
    u = Math.max(0, Math.min(1, to));
    rest();
    const n = near();
    if (n === heart) return;
    if (!moved) {
      moved = true;
      hint();
    }
    heart = n;
    since = performance.now();
    cancelAnimationFrame(frame);
    step(since);
  }
  /** Wherever it is let go, the sensor comes to rest on a heart. */
  function settle(k: Heart): void {
    const mine = ++trip,
      from = u;
    goal = k;
    range.value = String(side(k));
    speak(k);
    void run(
      calm() ? 0 : 160 + 420 * Math.abs(place(k) - from),
      (p) => {
        if (mine === trip) move(from + (place(k) - from) * p * p * (3 - 2 * p));
      },
      signal,
    );
  }
  range.value = String(side(goal));
  range.addEventListener('input', () => {
    beat.hold(2000);
    settle(side('baby') === Number(range.value) ? 'baby' : 'mother');
  });
  range.addEventListener('focus', () => {
    touched = true;
    rest();
    belly.classList.toggle('keys', held < 0);
  });
  range.addEventListener('keydown', () => belly.classList.add('keys'));

  // The whole belly can be touched. A finger slides the sensor once it moves sideways. One that moves up or down scrolls the page. A short tap on the sensor sends it to the other heart. Holding it still is listening.
  let held = -1,
    offset = 0,
    sliding = false,
    on = false,
    down = [0, 0],
    pressed = 0;
  const under = (e: PointerEvent) =>
    ((e.clientX - belly.getBoundingClientRect().left + offset - zero) / unit - 4) / 92;
  belly.addEventListener('pointerdown', (e) => {
    if (over || held >= 0 || e.button || e.target === sound) return;
    e.preventDefault();
    held = e.pointerId;
    belly.setPointerCapture(held);
    belly.classList.add('held');
    belly.classList.remove('keys');
    touched = true;
    trip++;
    rest();
    range.focus({ preventScroll: true });
    beat.hold();
    const { left, top } = belly.getBoundingClientRect(),
      dx = X(u) - (e.clientX - left);
    on = Math.hypot(dx, Y(u) - (e.clientY - top)) < size * 1.8;
    offset = on ? dx : 0;
    down = [e.clientX, e.clientY];
    pressed = performance.now();
    sliding = false;
  });
  belly.addEventListener('pointermove', (e) => {
    if (e.pointerId !== held) return;
    const dx = Math.abs(e.clientX - down[0]),
      dy = Math.abs(e.clientY - down[1]);
    if ((sliding ||= dx > 3 && dx > dy)) move(under(e));
  });
  belly.addEventListener('pointerup', (e) => {
    if (e.pointerId === held)
      settle(
        sliding
          ? nearest(u)
          : Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8
            ? goal
            : on
              ? performance.now() - pressed < 400
                ? other(goal)
                : goal
              : nearest(under(e)),
      );
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    belly.addEventListener(n, (e) => {
      if (e.pointerId !== held) return;
      held = -1;
      belly.classList.remove('held');
      if (n === 'pointerup') beat.hold(2000);
      else {
        beat.release();
        if (n === 'pointercancel') settle(nearest(u));
      }
    });

  /** Until someone takes it, the sensor leans towards the other heart now and then, so everybody sees that it can move. */
  async function invite(): Promise<void> {
    const lean = 0.09 * Math.sign(place('baby') - place('mother'));
    for (let n = 0; n < 6 && !calm(); n++) {
      await run(n ? 2000 : 900, () => {}, signal);
      if (touched || signal.aborted) return;
      await run(
        1100,
        (p) => {
          if (!touched) rest(u + lean * Math.sin(Math.PI * p) ** 2);
        },
        signal,
      );
    }
  }

  function end(took: Heart | null): void {
    if (over) return;
    trip++;
    cancelAnimationFrame(frame);
    const astray = goal === 'baby';
    // Whoever has found the baby keeps the sensor and its number, until the sensor goes back to where it was in this birth.
    u = place(goal);
    if (astray) {
      heart = goal;
      since = -Infinity;
      step(performance.now());
    } else plot.set({ heard: null });
    over = true;
    beat.follow(0);
    beat.release();
    belly.classList.add('still');
    range.disabled = range.hidden = true;
    slide.hidden = true;
    sound.remove();
    hear.remove();
    // The buttons leave their room until the answer comes, or the page would get shorter under the finger.
    hands.inert = true;
    hands.style.visibility = 'hidden';
    rest();
    done({ took, astray });
  }
  /** The sensor slides back to the heart the belt had found. The monitor gets its own number again when it arrives. */
  async function home(): Promise<void> {
    const from = u;
    u = place('mother');
    slide.textContent = 'The real monitor was here.';
    slide.hidden = false;
    await run(900, (p) => rest(from + (u - from) * p * p * (3 - 2 * p)), signal);
    if (!signal.aborted) plot.set({ heard: null });
  }
  const watch = new ResizeObserver(layout);
  watch.observe(belly);
  signal.addEventListener('abort', () => watch.disconnect());
  step(performance.now());
  hear.textContent = '';
  void invite();
  return {
    belly,
    hands,
    home,
    tell: () => {
      belly.classList.add('told');
      slide.hidden = true;
      names.hidden = false;
      layout();
    },
  };
}
