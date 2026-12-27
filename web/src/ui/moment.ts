import { stageAt } from '../core/clues';
import { HOLD_SECONDS, lastNumber } from '../core/recording';
import { Session, type Instant } from '../core/session';
import type { Case, Store } from '../core/store';
import { calm, h, run } from './dom';
import { find, type Found } from './find';
import { hedged, Instrument, RIGHT, type Label } from './instrument';
import { carried, showed, wasShown } from './kept';
import { Player } from './player';
import { clock, linePath, type Frame } from './plot';
import { pct, type Results } from './sum';
import { count, lastStretch, silence, Tail, type Count } from './tail';
import { Whole } from './whole';
import { answered, boxes, spelled, stayed, without, type Guess } from './words';

const many = (n: number) => n.toLocaleString('en-GB');
/** What the page is about, for someone who has never heard of it: when, what goes wrong, why it matters, what the AI does. */
const FINDS =
    'During labour, a belt on the mother’s belly records the baby’s heartbeat (CTG). Sometimes it picks up hers instead, and a baby in trouble can look fine. After the birth, my AI marks where to look.',
  /** The one place that explains the word. Everywhere else the page says electrode. */
  BLUE = 'Blue is an electrode on the baby’s head. Most births have none, and my AI never saw it.',
  /** Beside a count like “29 of 31”, or it would be read as the usual result. */
  PICKED = 'I chose this moment.',
  HEAD = 'Now the sensor on the baby’s head answers.';
/** What my AI says about the second, before the electrode does. */
const first = (i: Instant): [string, string] => [
  `My AI says: ${hedged(i).replace(/[^?]$/, '$&.')}`,
  'It knows the monitor’s number, the mother’s pulse and the contractions.',
];
/** Below the headline: first how long the mix-up was, then how many of its seconds my AI and the simulated alarm caught. */
const lasted = (n: Count): string =>
  `The mix-up lasted ${n.seconds} ${n.seconds === 1 ? 'second' : 'seconds'}. My AI caught ${n.flagged}, a simulated monitor alarm ${n.alarm}.`;
/** Time to read what stands there, also for someone who wants no motion. */
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const long = (s: number) => {
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} ${m < 120 ? 'hour' : 'hours'} ${m % 60} minutes`;
};

/** The minute before a case as the monitor drew it, with the number it ended on. */
function sketch(belt: Float32Array, at: number): SVGSVGElement {
  const f: Frame = { from: at - 60, to: at + 1, low: 50, high: 200, width: 120, height: 72 },
    art = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  art.setAttribute('viewBox', '-2 0 124 72');
  art.setAttribute('aria-hidden', 'true');
  line.setAttribute('d', linePath(belt, f));
  art.append(line);
  return art;
}

/** Where on the chart each curve carries its name: a second and a rate at which nothing else runs. */
const LABELS: Record<string, Label[]> = {
  DopMHRTrain0157: [
    { who: 'screen', name: 'Monitor', at: 7146, rate: 152 },
    { who: 'baby', name: 'Baby', at: 7147, rate: 49 },
    { who: 'mother', name: 'Mother’s pulse', at: 7101, rate: 86 },
  ],
};

/** What else the numbers around a moment show, as a heading and its text. For the first one: is 61 real, and was it the mother? A number in the text is a second of the recording, and leads there. */
const LOOK_CLOSER: Record<string, { before: [string, string]; twice: [string, ...(string | number)[]] }> = {
  DopMHRTrain0157: {
    before: [
      'A contraction set in. The baby’s heart fell, and the number on the screen rose.',
      'Half a minute before this moment, belt and electrode agreed at about 130. With the contraction the baby’s heart fell to 92 within three seconds, and the belt lost its signal. It came back at 88 for a few seconds, close to the baby’s 92, and was lost again. Then it showed 115, and the mother’s pulse was 113. From there the screen climbed to 137, while the electrode measured the baby in the sixties.',
    ],
    twice: [
      'Could the belt have counted the slow heart twice?',
      'Twice 61 is 122, so it is a fair question, and this half minute alone does not settle it. The second mix-up says more. At ',
      7360,
      ' into the recording the baby’s heart climbed from 60 to 106 within 20 seconds. A belt that counts double would have climbed from 120 to 212. The screen stayed near 130, and so did the mother’s pulse. So it was most likely hers. Either way, a normal number hid a slow heart.',
    ],
  },
};

/**
 * The mix-up around a second: from the first to the last second the electrode shows to be wrong, over pauses of up to 10 seconds.
 * Where the belt was silent for two seconds and came back more than 20 beats away, it had found another heart: the mix-up begins or ends there.
 */
function around(s: Session, at: number): [number, number] {
  const { belt, seconds } = s.recording,
    off = (t: number) => {
      const n = s.numbers(t);
      return n.screen > 0 && n.baby > 0 && Math.abs(n.screen - n.baby) > 20;
    };
  const end = (d: 1 | -1) => {
    let last = at,
      heard = at,
      before = 0;
    for (let t = at, quiet = 0, silent = 0; t >= 0 && t < seconds && quiet <= 10; t += d) {
      for (let k = 0; k < 4; k++) {
        const v = belt[t * 4 + (d > 0 ? k : 3 - k)];
        if (!(v > 0)) {
          silent++;
          continue;
        }
        if (before && silent >= 8 && Math.abs(v - before) > 20) return heard;
        before = v;
        silent = 0;
        heard = t;
      }
      if (off(t)) {
        last = t;
        quiet = 0;
      } else quiet++;
    }
    return last;
  };
  return [end(-1), end(1) + 1];
}

/** A slow heart counted twice looks much like a mother's pulse. Where both could explain the number, the seconds are counted in which each of them fits. */
function twice(s: Session, i: Instant, from: number, to: number): string[] {
  let hers = 0,
    met = 0,
    double = 0,
    read = 0;
  for (let t = from; t < to; t++) {
    const n = s.numbers(t);
    if (!n.screen) continue;
    if (n.mother) {
      met++;
      if (Math.abs(n.screen - n.mother) <= 10) hers++;
    }
    if (n.baby) {
      read++;
      if (Math.abs(n.screen - 2 * n.baby) <= 10) double++;
    }
  }
  if (i.screen < 110 || i.baby >= 110 || !met || double * 3 < read || hers / met <= double / read) return [];
  return [
    `The screen was within 10 beats of the mother’s pulse in ${hers} of the ${met} seconds in which both gave a number, and within 10 beats of twice the baby’s number in ${double} of ${read}.`,
  ];
}

/** Who caught it: the AI and the alarm on one second, in words that hold for every case. A mix-up also comes as one mark for each of its seconds. */
function caught(
  s: Session,
  i: Instant,
): { title: string; checked: string; said: string[]; rows?: [number, string, string[]][] } {
  const wrong = Math.abs(i.screen - i.baby) > RIGHT,
    minute = count(s, i.second - 60, i.second),
    rang = minute.alarm,
    apart = Math.abs(i.screen - i.mother),
    drawn = s.drawn();
  // Said of a second in which the screen was right. A grey mark is a doubt and no flag.
  const ai =
    i.verdict === 'no-mixup-found'
      ? 'My AI found no mix-up.'
      : drawn[i.second] === 'likely'
        ? 'My AI flagged a correct number by mistake.'
        : 'My AI doubted a correct number.';
  const fresh = s.fresh(i.second),
    reason = i.alarm
      ? ''
      : !i.mother
        ? ' At this second her sensor gave no number, so it had nothing to compare.'
        : !fresh
          ? ` At this second her sensor gave no new number, and the last one was ${apart} beats away. So it was not ringing.`
          : wrong
            ? ` At this second they were ${apart} apart, because two sensors rarely agree to the beat. So it was not ringing.`
            : ` At this second they were ${apart} apart: the screen showed the baby, not the mother. So it was not ringing.`;
  // An alarm that rang shortly before, while the electrode agreed with the screen, was a false one.
  const falsely = !wrong && rang > 0 && minute.falsely === rang;
  // Counted as it is drawn: black marks are flags, grey ones doubts.
  const [from, to] = around(s, i.second),
    c = s.check({ from, to, at: i.second }),
    { alarm: rung, flagged: kept, unsure } = count(s, from, to);
  // Stands above the counts: not every second they speak of could be checked.
  const checked = `The electrode could check ${c.read} of them, and ${c.wrong === c.read ? 'every time' : `in ${c.wrong}`} the screen was more than 20 beats away.`;
  const every = (is: (t: number) => string) => Array.from({ length: to - from }, (_, k) => is(from + k)),
    seconds = (n: number) => (n === 1 ? 'second' : 'seconds');
  return {
    title: wrong
      ? `The mix-up lasted about ${to - from} seconds.`
      : `The simulated alarm was ${i.alarm ? 'ringing' : 'quiet'} at this second. ${ai}`,
    ...(wrong
      ? {
          rows: [
            [
              kept,
              `${seconds(kept)} of the mix-up flagged by my AI${unsure ? `, ${unsure} more unsure` : ''}`,
              every((t) => (drawn[t] === 'likely' ? 'look' : drawn[t] === 'unclear' ? 'open' : '')),
            ],
            [
              rung,
              `${seconds(rung)} of the mix-up in which the simulated alarm rang`,
              every((t) => (s.alarm[t] ? 'look' : '')),
            ],
          ] as [number, string, string[]][],
        }
      : {}),
    checked,
    said: [
      ...(wrong
        ? [
            'When the electrode falls silent, its last number counts for up to three more seconds, here and in the record of a birth. In the test it does not. The recording does not say whether staff saw the mix-up, or how the baby did.',
          ]
        : []),
      ...twice(s, i, from, to),
      `Monitors can warn when their number and the mother’s pulse coincide. Makers use different rules: in the manuals I found, one warns at once and the others after one to three minutes. The alarm here is simulated and speaks up at once: it rings while both sensors deliver new numbers and these are within 5 beats of each other.${reason}${!wrong && !i.alarm && rang ? ` In the minute before, it had rung for ${rang} ${rang === 1 ? 'second' : 'seconds'}${falsely ? ', although the screen was right then too' : ' in all'}.` : ''}`,
      `My AI is a small neural network that runs in your browser. It gets the belt, the mother’s pulse and the contractions, never the electrode. ${s.late} seconds after this moment it answered: ${hedged(i).replace(/[^?]$/, '$&.')} Under the chart, a tall black mark means flagged, a low grey one unsure.`,
    ],
  };
}

/** One recorded moment: a number, a question, and the baby's own electrode as the answer. */
export async function momentView(
  root: HTMLElement,
  store: Store,
  signal: AbortSignal,
  asked: URLSearchParams,
): Promise<void> {
  const { cases } = store.library,
    index = Math.max(0, Math.min(cases.length - 1, Number(asked.get('case') ?? 1) - 1 || 0)),
    c = cases[index],
    clip = store.clip(c.clip);
  const recording = await store.recording(c.clip);
  if (signal.aborted) return;
  const session = new Session(recording, store.delay, store.library.policy);
  store
    .readings(c.clip, true)
    .then((r) => {
      if (!signal.aborted) {
        session.learn(r);
        stage.dataset.read = '';
        if (!index) late = lastStretch(session);
        plot.redraw();
        after();
        if (!controls.hidden) bar();
        if (!rest.hidden && plot.view.words === 'sentence' && !stage.classList.contains('away')) result();
      }
    })
    .catch((e: Error) => {
      if (signal.aborted) return;
      trouble.textContent = e.message;
      unread = 'My AI could not read this recording.';
      if (!rest.hidden && plot.view.words === 'sentence') result();
    });

  // Without a case in the address, the visitor holds the sensor first, and most likely makes the monitor's mistake.
  const searching = !asked.has('case') && !asked.has('shown');
  const labour = stageAt(c.at, clip.secondStage);
  let found: Found | null = null,
    unread = 'My AI is still getting ready.';
  const caption = h('p', { class: 'caption', role: 'status' }),
    trouble = h('p', { class: 'problems', role: 'alert' });
  /** The headline: what matters most stands large, what belongs to it small below. It is read aloud in the same order. Where the large sentences don't fit on one line, each begins its own. After an answer the line below it says what the AI did, in a size between the two. */
  const lined = ([big, ...small]: string[], second = 'small') =>
      h(
        'span',
        {},
        h('span', { class: 'big' }, ...(big.match(/[^.]+\.?\s*/g) ?? []).map((t) => h('span', {}, t))),
        ...small.flatMap((t, k) => [' ', h('span', { class: k ? 'small' : second }, t)]),
      ),
    say = (...lines: string[]) => caption.replaceChildren(lined(lines)),
    result = () => caption.replaceChildren(lined(told(), 'did'));
  let room = 0;
  /**
   * Keeps the room for the longest headline that can still come, from the question on, so that the chart below stands still.
   * The AI may not have read this far, so there is room for all it could say. A copy is measured that nobody sees or hears.
   * During the search the question gets this room, and the style sheet takes it from the height of the chart.
   */
  const hold = () => {
    const n = count(session, ...counted),
      twin = h('p', { class: 'caption' }),
      tall = (lines: string[], second?: string) => {
        twin.replaceChildren(lined(lines, second));
        return twin.offsetHeight;
      };
    caption.before(twin);
    task.style.minHeight = '0';
    const opening = task.isConnected ? task.offsetHeight : 0;
    task.style.minHeight = '';
    const most = Math.max(
      room,
      opening,
      ...replies().flatMap((r) =>
        [0, n.seconds].map((flagged) => tall(told(r, { ...n, flagged, unsure: 0 }), 'did')),
      ),
      tall(boxes({ look: 9, open: 9, clear: 9 }, one)),
      index ? 0 : tall(stayed(99, { ...n, read: 999, right: 0, doubted: 1 }, 999)),
    );
    twin.remove();
    page.style.setProperty('--told', `${most}px`);
    if (!task.isConnected) caption.style.minHeight = `${most}px`;
  };
  if (!searching)
    caption.append(
      index
        ? `${c.name.replace(/^./, (x) => x.toUpperCase())}. A real birth, ${long(c.at)} into the recording${labour ? `, in the ${labour} stage of labour` : ''}.`
        : `A real birth, ${long(c.at)} into the recording. A belt on the mother’s skin listens for the baby’s heart.`,
    );
  // A second click in the same place must not hit what has only just appeared there.
  let deaf = 0;
  const rests = () => {
    deaf = performance.now() + 400;
    controls.classList.add('fresh');
    setTimeout(() => {
      if (performance.now() >= deaf - 5) controls.classList.remove('fresh');
    }, 400);
  };
  const plot = new Instrument(
      session,
      (s) => {
        if (performance.now() >= deaf) player.seek(s);
      },
      signal,
    ),
    from = plot.around(c.at);
  plot.view = {
    from,
    at: c.at,
    pen: c.at + 1,
    truth: false,
    electrode: true,
    words: 'sentence',
    live: false,
    line: 0,
    fall: 0,
    toco: index > 0,
  };
  plot.hedges = true;
  plot.named = 'the mix-up';
  plot.labels = LABELS[c.clip] ?? [];
  const player = new Player(plot, () => bar(), signal);
  // Only the mother's heart taken for the baby's is an answer to carry on. Whoever found the baby, or only looked, has said nothing about this screen.
  const search = searching
    ? find(session, plot, c.at, asked.has('flip'), signal, (f) => {
        found = f;
        void reveal(f.took === 'mother' ? 'baby' : null);
      })
    : null;

  // The question stands where the answer will land.
  const answer = (label: string, guess: Guess, cls = 'solid') =>
    h(
      'button',
      {
        type: 'button',
        class: cls,
        onclick: () => {
          void reveal(guess);
        },
      },
      label,
    );
  const ask = h(
      'div',
      { class: 'ask' },
      h('h1', {}, 'Whose heartbeat is on that screen?'),
      h(
        'div',
        { class: 'acts' },
        answer('The baby’s', 'baby'),
        answer('The mother’s', 'mother'),
        ...(index ? [answer('Neither', 'neither')] : []),
        answer('Just show me', null, 'plain'),
      ),
    ),
    task = h(
      'div',
      { class: 'task' },
      h('h1', {}, 'Two hearts beat here. Which one is the baby’s?'),
      h('p', {}, FINDS),
    );
  const title = h('h1', { class: 'unseen', hidden: true }, 'The sensor on the baby’s head answers'),
    stage = h(
      'div',
      { class: 'stage' },
      title,
      plot.root,
      search ? search.belly : ask,
      search &&
        h(
          'p',
          { class: 'made-up' },
          h('span', { class: 'long' }, 'The heart rates were recorded. The places and sounds are added.'),
          h('span', { class: 'short' }, 'Real heart rates, added places.'),
        ),
    ),
    controls = h('div', { class: 'bar', hidden: true }),
    REPLAY = 'This is a replay of a finished recording.',
    purpose = h('div', { class: 'purpose' }, h('p', {}, FINDS)),
    /** What stands under the buttons, one or more paragraphs. */
    below = (...parts: (Node | string)[][]) => purpose.replaceChildren(...parts.map((t) => h('p', {}, ...t))),
    /** After the answer: for whom it is made, and what it does not do. */
    serves = () =>
      below([
        h(
          'strong',
          {},
          'For midwives and doctors who go back through a birth: where to look first, and what to learn for the next one.',
        ),
        ...(index
          ? []
          : [
              ` How do I know the baby’s heart was at ${session.at(c.at).baby}? The two sensors came in separate files. `,
              h('a', { href: '#match' }, 'Put them together yourself'),
              '.',
            ]),
      ]),
    rest = h('div', { class: 'rest', hidden: true });
  controls.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
    },
    { capture: true },
  );
  plot.onlayout = (left, top) => {
    stage.style.setProperty('--ask-x', `${left + 24}px`);
    stage.style.setProperty('--ask-y', `${top}px`);
  };

  let shown = 0;
  const { screen, mother, baby } = session.at(c.at),
    wrong = Math.abs(screen - baby) > RIGHT,
    hers = mother > 0 && Math.abs(screen - mother) <= 15,
    mixup = wrong ? around(session, c.at) : null,
    /** The seconds the headline counts: the mix-up, or the last minute where the monitor was right. */
    counted = mixup ?? ([c.at - 59, c.at + 1] as const);
  // From the one minute to all of them: the same line, drawn further and further away.
  const open = (second: number) => {
      mark();
      location.hash = `#review?birth=${c.clip}&at=${second}`;
    },
    minute: [number, number] = [from, c.at + 1];
  let whole: Whole | null = null,
    tail: Tail | null = null,
    late: [number, number] | null = null;
  const all = Math.round(clip.seconds / 60),
    minutes = (from: number) => spelled(Math.round((clip.seconds - from) / 60)),
    one = `The minute you just saw is one of ${all}.`;
  const pull = h(
      'button',
      {
        type: 'button',
        class: 'solid',
        onclick: () => {
          further();
          void away();
        },
      },
      `See all ${all} minutes`,
    ),
    back = h(
      'button',
      {
        type: 'button',
        class: 'plain',
        onclick: () => {
          mark();
          void near();
        },
      },
      'Back to the minute',
    ),
    onward = h(
      'button',
      {
        type: 'button',
        class: 'plain',
        onclick: () => {
          void later();
        },
      },
      `Replay the next ${minutes(c.at + 1)} minutes`,
    ),
    /** The way on from the answer: what gave the mix-up away, and three births to try it on. */
    learn = h('a', { class: 'solid', href: '#spot' }, 'Could you have noticed?'),
    more = h('a', { class: 'outlined', href: '#moment?case=3' }, 'One more: this number is falling'),
    into = h('a', { class: 'solid', href: `#review?birth=${c.clip}` }, 'Go through this birth');
  /** Whoever leaves after the answer comes back to the answer, not to the question. */
  const mark = () => {
    if (plot.view.truth) history.replaceState(null, '', `#moment?case=${index + 1}&shown=1`);
  };
  /** The whole birth is a step of its own, so the browser's way back leads to the answer and not out of the page. */
  const further = () => {
    mark();
    history.pushState(null, '', `#moment?case=${index + 1}&shown=1&all=1`);
  };
  root.addEventListener(
    'click',
    (e) => {
      if ((e.target as Element).closest('a[href^="#"]')) mark();
    },
    { capture: true, signal },
  );
  /** The chart gives its place to a picture that begins exactly on it. */
  function hand(): number {
    serves();
    player.pause();
    still(true);
    plot.set({
      from: plot.around(c.at),
      at: c.at,
      pen: c.at + 1,
      truth: true,
      words: 'sentence',
      live: false,
      line: 1,
      fall: 1,
      moment: null,
    });
    minute[0] = plot.view.from;
    plot.root.inert = true;
    controls.replaceChildren();
    return ++shown;
  }
  /** From the minute to the last second: the chart draws together, then time runs on. */
  async function later(): Promise<void> {
    if (!late) return;
    const job = hand(),
      n = count(session, ...late),
      before = count(session, 0, late[0]);
    tail ??= new Tail(
      session,
      c.at,
      () => minute[0],
      late,
      () => plot.start(),
      signal,
    );
    whole?.root.remove();
    stage.append(tail.root);
    stage.classList.add('away');
    upper();
    below([REPLAY]);
    heading.textContent = heading.textContent!.replace(/^The mix-up/, 'The first mix-up');
    const { word, checked } = tail,
      left = clip.seconds - word;
    hold();
    say('A replay: the recording runs on, as if my AI had been listening.');
    tail.draw(0, c.at + 1);
    await run(
      1300,
      (p) => {
        if (job === shown) tail!.draw(p, c.at + 1);
      },
      signal,
    );
    const time = (ms: number, from: number, to: number) =>
      run(
        ms,
        (p) => {
          if (job !== shown) return;
          const pen = from + p * (to - from);
          tail!.draw(1, pen);
          showed(c.clip, minute[0], Math.floor(pen));
        },
        signal,
      );
    await time(2400, c.at + 1, word);
    if (signal.aborted || job !== shown) return;
    say('It happened again a minute later.', 'The simulated alarm rang first. Now my AI flags it.');
    await time(1600, word, word);
    if (signal.aborted || job !== shown) return;
    await time(3000, word, clip.seconds);
    if (signal.aborted || job !== shown) return;
    say(...end());
    below(
      [
        `The shaded part is where my AI doubted the number. The electrode could check ${checked.read} of its ${n.seconds} seconds: the screen was wrong in ${checked.off} and right in ${checked.right}. My AI also doubted ${checked.doubted === checked.right ? `all ${checked.right}` : `${checked.doubted} of the ${checked.right}`} seconds in which the screen was right. In ${checked.read - checked.off - checked.right} of the ${checked.read} checked seconds the two numbers were 8 to 20 beats apart.`,
      ],
      [
        `${REPLAY} After its first flag in the shaded part the recording ran on for ${Math.floor(left / 60)} minutes and ${left % 60} seconds. From ${clock(late[0])} on, the screen was within 10 beats of the mother’s pulse in ${pct(n.near / n.met)} of the seconds in which both gave a number, before that in ${pct(before.near / before.met)}. At ${clock(silence(session))} the electrode falls silent. Whether the baby was already born by then, the recording does not say.`,
      ],
    );
    minute[1] = clip.seconds;
    pull.className = 'solid';
    controls.replaceChildren(pull, back);
    rests();
    pull.focus({ preventScroll: true });
  }
  async function away(): Promise<void> {
    if (!session.readings.length) return;
    const from = tail?.root.isConnected ? tail : null,
      job = from ? ++shown : hand();
    // The same picture and the same way on stand further down. Once is enough.
    birth.hidden = true;
    serves();
    controls.replaceChildren();
    if (!from) minute[1] = c.at + 1;
    whole = new Whole(session, c.at, minute, from ? from.stands : () => plot.start(), signal, open);
    stage.append(whole.root);
    from?.root.remove();
    stage.classList.add('away');
    upper();
    const seen = from ? `Those were ${minutes(minute[0])} minutes of ${all}.` : one;
    say(seen);
    whole.draw(0);
    await run(
      from ? 1800 : 2600,
      (p) => {
        if (job === shown) whole!.draw(p);
      },
      signal,
    );
    if (signal.aborted || job !== shown) return;
    const n = { look: 0, open: 0, clear: 0 };
    for (const b of session.record()) n[b.state]++;
    await whole.mark(signal, () => {
      if (job === shown) say(...boxes(n, seen));
    });
    if (signal.aborted || job !== shown) return;
    controls.replaceChildren(...(index ? [into, back] : [into, more, back]));
    rests();
    into.focus({ preventScroll: true });
  }
  async function near(): Promise<void> {
    const job = ++shown,
      over = tail?.root.isConnected;
    serves();
    minute[0] = plot.view.from;
    controls.replaceChildren();
    result();
    // The way back is one move, whatever lay between.
    if (!over && whole) {
      minute[1] = c.at + 1;
      const root = whole.root;
      whole = new Whole(session, c.at, minute, () => plot.start(), signal);
      root.replaceWith(whole.root);
      whole.finished();
    }
    await run(
      1300,
      (p) => {
        if (job !== shown) return;
        if (over) tail!.draw(1 - p, c.at + 1);
        else whole?.draw(1 - p);
      },
      signal,
    );
    if (signal.aborted || job !== shown) return;
    here();
    plot.set({ moment: mixup });
    bar();
    rests();
    (controls.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
  }
  const here = () => {
    stage.classList.remove('away');
    plot.root.inert = false;
    whole?.root.remove();
    tail?.root.remove();
  };
  let reply = '';
  /** The answer, and below it what the AI made of the moment on its own. That line waits for the AI's readings. */
  const told = (r = reply, n = session.readings.length ? count(session, ...counted) : null): string[] => [
    r,
    n ? (wrong ? lasted(n) : without(wrong, n)) : unread,
    `${BLUE} ${PICKED}`,
  ];
  /** The replay's last words. */
  const end = (): string[] => stayed(tail!.word - late![0], tail!.checked, late![1] - late![0]);
  /** What the answer to the question gets to hear. */
  const replyTo = (guess: Guess): string => answered(guess, screen, wrong, hers);
  /** The same after the search. The belly below the chart shows whose heart the monitor had. */
  const ending = (took: Found['took']) =>
    took === 'mother'
      ? replyTo('baby')
      : took === 'baby'
        ? 'You found the baby. The monitor had not.'
        : replyTo('neither');
  const replies = () =>
    searching
      ? (['mother', 'baby', null] as const).map(ending)
      : (['baby', 'mother', 'neither', null] as const).map(replyTo);
  /** The belly belongs to one second. While time runs, the chart takes its place. */
  const still = (yes: boolean) => {
    const was = stage.classList.contains('running');
    stage.classList.toggle('running', searching && !yes);
    if (searching && !yes && !was) upper();
  };
  /** The first words after an answer always stand in view, also on a phone or a very short window. */
  const upper = () => {
    const top = caption.getBoundingClientRect().top;
    if (top < 0) scrollBy({ top: top - 10, behavior: 'instant' });
  };
  /** Whoever slid the sensor to the baby sees it lie there, and then go back to where the real one was. */
  async function returns(): Promise<void> {
    if (found!.took) {
      say('You found the baby.');
      await wait(calm() ? 1200 : 900);
      if (signal.aborted) return;
      say('You found the baby. The monitor had not.');
    } else say('The real monitor was on the other heart.');
    await search!.home();
    await wait(calm() ? 1200 : 500);
    page.classList.remove('returning');
  }
  async function reveal(guess: Guess): Promise<void> {
    let stood = plot.root.getBoundingClientRect().top;
    /** The chart keeps its place in the window, whatever has come or gone above it. */
    const steady = () =>
      scrollBy({
        top: Math.min(
          plot.root.getBoundingClientRect().top - stood,
          caption.getBoundingClientRect().top - 10,
        ),
        behavior: 'instant',
      });
    player.pause();
    deaf = Infinity;
    title.hidden = false;
    if (task.isConnected) {
      room = task.offsetHeight;
      task.remove();
      page.classList.toggle('returning', found!.astray);
      page.classList.remove('seeking');
      hold();
      steady();
      if (found!.astray) {
        await returns();
        if (signal.aborted) return;
        stood = plot.root.getBoundingClientRect().top;
      }
      search!.hands.remove();
    }
    if (searching) still(true);
    here();
    ask.hidden = true;
    controls.hidden = false;
    purpose.hidden = false;
    serves();
    // The first answer counts here too. One that comes after the electrode's says so in the record.
    const had = carried.get(c.clip);
    if (!had || (guess && !had.decision))
      carried.set(c.clip, { at: c.at, decision: guess, seen: wasShown(c.clip, c.at, c.at + 1) });
    showed(c.clip, plot.around(c.at), c.at + 1);
    const job = ++shown;
    reply = found ? ending(found.took) : replyTo(guess);
    hold();
    // My AI goes first, from what it could know without the sensor on the baby's head. If it is not ready yet, that sensor doesn't wait for it.
    const early = session.readings.length > 0;
    say(...(early ? first(session.at(c.at)) : [HEAD]));
    plot.set({
      from: plot.around(c.at),
      at: c.at,
      pen: c.at + 1,
      truth: true,
      words: 'sentence',
      live: false,
      line: 0,
      fall: 0,
      early,
      moment: null,
    });
    controls.replaceChildren();
    if (searching) steady();
    else if (innerWidth < 720)
      plot.root.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
    else upper();
    if (early) {
      if (!calm()) await wait(1600);
      if (signal.aborted || job !== shown) return;
      say(HEAD);
    }
    // The electrode's line runs along the screen's line first. The words let go when the lines have come apart.
    await run(
      1500,
      (p) => {
        if (job === shown) plot.set({ line: 1 - (1 - p) ** 1.8 });
      },
      signal,
    );
    if (wrong)
      await run(
        620,
        (p) => {
          if (job === shown) plot.set({ fall: p * 0.999 });
        },
        signal,
      );
    // The baby's number has just landed. For a moment nothing else asks to be read.
    if (wrong && !calm()) await wait(1000);
    if (signal.aborted || job !== shown) return;
    result();
    search?.tell();
    plot.set({ line: 1, fall: 1, early: false, moment: mixup });
    rest.hidden = false;
    bar();
    rests();
    after();
    (controls.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
  }

  const speed = h(
    'select',
    { 'aria-label': 'Speed' },
    ...[1, 4, 10].map((n) =>
      h('option', { value: n, selected: n === 4 }, n === 1 ? 'real time' : `${n} times faster`),
    ),
  );
  speed.addEventListener('change', () => {
    player.speed = Number(speed.value);
  });
  const small = (label: string, does: () => void) =>
    h('button', { type: 'button', class: 'plain', onclick: does }, label);
  const play = h('button', { type: 'button', class: 'solid', onclick: () => player.toggle() });
  const beyond = small(`See all ${all} minutes`, () => {
      further();
      void away();
    }),
    moving = [
      play,
      small('Back 1 s', () => player.seek(plot.view.at - 1)),
      small('On 1 s', () => player.seek(plot.view.at + 1)),
      h('label', { class: 'speed' }, speed),
      small('See the reveal again', () => {
        void reveal(null);
      }),
      beyond,
    ];
  function bar(): void {
    const v = plot.view;
    if (!v.truth || v.fall < 1 || stage.classList.contains('away')) return;
    if (v.words === 'sentence') {
      play.textContent = 'Play it second by second';
      play.className = 'plain';
      const had = controls.contains(document.activeElement);
      pull.className = index ? 'solid' : 'outlined';
      controls.replaceChildren(
        ...(index ? [] : [learn]),
        ...(session.readings.length ? [pull] : []),
        play,
        ...(late ? [onward] : []),
      );
      if (had) (controls.firstElementChild as HTMLElement).focus({ preventScroll: true });
      return;
    }
    still(false);
    showed(c.clip, v.from, Math.floor(v.pen));
    play.className = 'solid';
    // Once everything is on view, the mix-up is shaded and named, so that the marks inside it can be told from those after it.
    const shade = player.playing || v.live ? null : mixup;
    if (`${v.moment ?? ''}` !== `${shade ?? ''}`) plot.set({ moment: shade });
    play.textContent = player.playing ? 'Pause' : 'Play';
    if (!moving[1].isConnected) {
      const had = controls.contains(document.activeElement);
      controls.replaceChildren(...moving);
      if (had) play.focus({ preventScroll: true });
    }
    if (player.playing)
      say(
        'Black is the monitor, blue the baby, dotted the mother’s pulse.',
        `My AI answers ${session.late} seconds late, so its row lags behind.`,
      );
    else say(...tell(session.at(v.at)), ...(v.at >= plot.end - 1 ? [ends] : []));
  }
  /** What there is to say about the second under the cursor. */
  function tell(i: Instant): string[] {
    if (!i.screen) return ['The monitor shows no number here.'];
    if (!i.baby) return ['The electrode gives no number here.'];
    if (Math.abs(i.screen - i.baby) > RIGHT)
      return [`Here the screen is ${Math.abs(i.screen - i.baby)} beats away from the baby.`];
    return i.mother > 0 && Math.abs(i.screen - i.mother) <= RIGHT
      ? [
          'All three are close here.',
          `The screen could be showing either heart.${i.headline.includes('not the baby') ? ' My AI still doubts the number.' : ''}`,
        ]
      : ['Here the screen and the baby agree.'];
  }
  const ends = 'The recording does not say whether staff saw the mix-up, or how the baby did.';

  // What comes after the moment: who caught it, why it matters, the whole birth, the other moments, the count.
  const part = (title: string, ...body: Node[]) =>
      h('section', { class: 'part split' }, h('h2', {}, title), h('div', {}, ...body)),
    p = (...t: (Node | string)[]) => h('p', {}, ...t);
  const others = h(
    'ul',
    { class: 'cases' },
    ...cases.map((o: Case, n) => {
      if (n === index) return null;
      const number = h('b', { class: 'n' }, '–'),
        line = h('span', { class: 'sketch' }, number);
      void store.recording(o.clip).then(
        (r) => {
          number.textContent = String(Math.round(lastNumber(r.belt, o.at + 1, HOLD_SECONDS)));
          line.prepend(sketch(r.belt, o.at));
        },
        () => {},
      );
      return h(
        'li',
        {},
        h('a', { href: `#moment?case=${n + 1}` }, line, h('span', { class: 'name-of' }, o.name)),
      );
    }),
  );
  const closer = LOOK_CLOSER[c.clip],
    /** One step of the closed account: a heading and what the numbers show. */
    step = (title: string, ...body: Node[]) => [h('h3', {}, title), ...body],
    who = h('div'),
    /** How long the mix-up was. Once the replay has shown a second one, it calls this one the first. */
    heading = h('h2', { class: 'large' }),
    again = h('div'),
    birth = h('div'),
    compare = h('section', { class: 'part split' }),
    tested = h('section', { class: 'part split' });
  function after(): void {
    if (rest.hidden || !session.readings.length || who.childElementCount) return;
    const { title, checked, said, rows } = caught(session, session.at(c.at)),
      blocks = session.record(),
      n = (state: string) => blocks.filter((b) => b.state === state).length;
    if (rows) {
      heading.textContent = title;
      who.append(
        h(
          'section',
          { class: 'part' },
          heading,
          p(checked),
          p(
            'Some monitors warn when the baby’s number comes too close to the mother’s pulse. I simulated that alarm. It needs a number from her at the same moment.',
          ),
          h(
            'div',
            { class: 'seconds' },
            ...rows.map(([count, words, marks]) =>
              h(
                'div',
                {},
                h('p', {}, h('b', { class: 'n' }, String(count)), ' ', h('span', {}, words)),
                h(
                  'div',
                  { class: marks.length > 60 ? 'ticks many' : 'ticks', 'aria-hidden': 'true' },
                  ...marks.map((m) => h('i', { class: m })),
                ),
              ),
            ),
          ),
          h(
            'details',
            {},
            h('summary', {}, 'How this was counted'),
            ...said.map((t) => p(t)),
            searching && p('On a real monitor the two hearts can also sound different.'),
          ),
          steps ?? null,
        ),
      );
    } else who.append(part(title, ...said.map((t) => p(t))));
    const picture = new Whole(session, c.at, [plot.around(c.at), c.at + 1], () => null, signal, open);
    if (late) {
      const end = silence(session),
        x = count(session, late[0], end),
        all = count(session, ...late),
        before = count(session, 0, late[0]);
      again.append(
        ...step(
          'A minute later it happened again, and this time it went on.',
          p(
            `From ${clock(late[0])} to ${clock(end)} into the recording, the screen was within 10 beats of the mother’s pulse in ${x.near} of the ${x.met} seconds in which both gave a number. Before that it had been ${many(before.near)} of ${many(before.met)}. The electrode could check ${x.read} seconds: in ${x.off} the screen was more than 20 beats away from the baby, in ${x.right} it was right.`,
          ),
          p(
            `Then the electrode falls silent, and the number stays close to the mother’s pulse until the recording ends. Whether the baby was already born by then, the recording does not say. My AI flagged ${all.flagged} of these ${all.seconds} seconds, and the simulated alarm rang in ${all.alarm}.`,
          ),
          p(
            h(
              'button',
              {
                type: 'button',
                class: 'plain',
                onclick: () => {
                  plot.root.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
                  void later();
                },
              },
              'See these minutes',
            ),
          ),
        ),
      );
    }
    birth.append(
      h(
        'section',
        { class: 'part whole-part' },
        h(
          'h2',
          { class: 'large' },
          `That was one minute. The birth was recorded for ${Math.round(clip.seconds / 60)}.`,
        ),
        picture.root,
        h(
          'div',
          { class: 'after' },
          h('a', { class: 'solid', href: `#review?birth=${c.clip}` }, 'Go through this birth'),
          p(
            `My AI reads all of it and gives every five minutes a box: ${n('look')} to look at again, ${n('open')} it can’t tell, ${n('clear')} without a mix-up found. `,
            h(
              'a',
              { href: 'https://www.nice.org.uk/guidance/ng229/chapter/Recommendations', rel: 'noreferrer' },
              'British guidance',
            ),
            ' asks staff to tell the two hearts apart that often in the second stage of labour.',
          ),
        ),
      ),
    );
    picture.finished();
  }
  /** What the numbers around the first moment show, for whoever wants to know. Closed, because the chart has just told the story. */
  const steps =
    closer &&
    h(
      'details',
      {},
      h('summary', {}, 'What happened here, step by step'),
      ...step(
        closer.before[0],
        p(closer.before[1]),
        p(
          'A mother’s pulse typically rises with a contraction. A baby’s heart more often falls. ',
          h(
            'a',
            { href: 'https://doi.org/10.1016/j.ijgo.2015.06.020', rel: 'noreferrer' },
            'International guidance',
          ),
          ' names this pattern as a sign that the belt may have found the mother.',
        ),
      ),
      ...step(
        closer.twice[0],
        p(
          ...closer.twice.slice(1).map((x) =>
            typeof x === 'number'
              ? h(
                  'a',
                  {
                    href: `#review?birth=${c.clip}&example=1&at=${x}`,
                    'aria-label': `${clock(x)}: see these seconds`,
                  },
                  clock(x),
                )
              : x,
          ),
        ),
      ),
      again,
    );
  // Whoever opens it reads there what the electrode, the AI and the alarm said until the end of the recording.
  steps?.addEventListener('toggle', () => {
    if (steps.open && late) showed(c.clip, ...late);
  });
  rest.append(
    who,
    part(
      'A normal number can hide a baby in trouble.',
      p(
        'When a baby’s heart stays slow, minutes count. A normal number on the screen hides that they are passing. An electrode on every baby is no way out: it can only be attached after the waters have broken, and it can pass an infection from mother to child. So ',
        h(
          'a',
          { href: 'https://doi.org/10.1016/j.ijgo.2015.06.020', rel: 'noreferrer' },
          'international guidance',
        ),
        ' starts with the belt. My AI is made for the births without an electrode. Here you see births with one, so that you can check it.',
      ),
      p(
        'It is common. In one hospital in Ottawa, the mother’s pulse was shown as the baby’s at least once in 721 of 1,313 recordings. In 35 of them this might have led to harm. ',
        h(
          'a',
          { href: 'https://doi.org/10.1016/S1701-2163(15)30408-4', rel: 'noreferrer' },
          'Read the count',
        ),
        '.',
      ),
      p(
        'Doctors in Canada went back through 34 closed legal cases of babies who were harmed or died. In 13 of them, experts judged that the mother’s pulse on the monitor had delayed the birth, by about 44 minutes on average. The authors conclude that such harm may be preventable, by teaching staff about the mix-up and by routinely using technology that detects it. This tool is made for the teaching: it goes through the recording afterwards. ',
        h('a', { href: 'https://doi.org/10.1016/j.jogc.2025.103128', rel: 'noreferrer' }, 'Read the study'),
        '.',
      ),
    ),
    tested,
    birth,
    part(
      'Four more moments',
      p('I chose them to show different things, also a mix-up my AI misses and a correct number it doubts.'),
      others,
    ),
    compare,
    h(
      'div',
      { class: 'part why' },
      h(
        'p',
        {},
        'I was there when someone was being born. The technology failed. They almost didn’t make it.',
      ),
      h('p', {}, 'I’m keeping private who it was and what failed.'),
      h(
        'p',
        {},
        'I can’t go back to that birth. The births here are others, from public recordings. My AI goes back through them.',
      ),
    ),
  );
  store.json<Results>('test').then(
    (r) => {
      const m = r.all.rates['This model'],
        same = r.same_false_flags[0],
        silent = r['sensor off'].rates,
        half = r.by_birth.her_sensor_gave_no_number;
      // The question every engineer asks first: why not just compare the two numbers?
      compare.append(
        ...part(
          `Why not just compare the two numbers? In ${Math.abs(half - 0.5) < 0.02 ? 'half' : pct(half)} of the wrong seconds, there was only one.`,
          p(
            'An alarm compares the screen with the mother’s pulse, and her sensor often gives no number. ',
            `When it had been silent for more than a minute, the simulated alarm found ${silent['Simulated monitor alarm'].caught === 0 ? 'none' : pct(silent['Simulated monitor alarm'].caught)} of the wrong seconds. My AI found ${pct(silent['This model'].caught)}, and also flagged ${pct(silent['This model'].false_flag)} of the correct ones.`,
          ),
          p(h('a', { href: '#moment?case=2' }, 'See such a moment')),
        ).childNodes,
      );
      tested.append(
        ...part(
          `In ${r.births} birth recordings it had never seen, my AI found ${pct(same.model_caught)} of the wrong seconds. A simulated alarm found ${pct(same.alarm_caught)}.`,
          p(
            `The electrode decided what was wrong. For a fair comparison, both raise a false flag in ${(same.false_flag * 100).toFixed(1)}% of the time in which the screen was right. This site is set to flag more readily: it found ${pct(m.caught)}, with false flags in ${(m.false_flag * 100).toFixed(1)}%.`,
          ),
          h(
            'div',
            { class: 'acts' },
            h('a', { class: 'outlined', href: '#evidence' }, 'See how it was tested'),
          ),
        ).childNodes,
      );
    },
    () => {},
  );

  const page = h(
    'div',
    { class: searching ? 'moment sought seeking' : 'moment' },
    searching && task,
    caption,
    stage,
    search?.hands,
    controls,
    purpose,
    trouble,
    rest,
  );
  purpose.hidden = searching;
  root.replaceChildren(page);
  hold();
  plot.redraw();
  void document.fonts.ready.then(() => {
    if (signal.aborted) return;
    hold();
    plot.redraw();
  });
  // Only a new width breaks the lines anew. A phone also reports its address bar coming and going.
  let wide = innerWidth;
  addEventListener(
    'resize',
    () => {
      if (innerWidth === wide) return;
      wide = innerWidth;
      room = 0;
      hold();
    },
    { signal },
  );
  addEventListener(
    'keydown',
    (e) => {
      if (
        e.key.toLowerCase() === 'r' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        plot.view.truth &&
        !(e.target as HTMLElement).matches('input:not([type=range]),select')
      )
        void reveal(null);
    },
    { signal },
  );
  if (asked.has('shown')) {
    void reveal(null);
    if (calm()) return;
  }
}
