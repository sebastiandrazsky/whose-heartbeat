import '../practice.css';
import { Session } from '../core/session';
import type { Store } from '../core/store';
import { calm, h } from './dom';
import { showed } from './kept';
import { Trace, type Pin, type Sensor } from './trace';

type Guess = 'baby' | 'mother' | 'unsure';
type Text = (Node | string)[];

const NICE =
    'https://www.nice.org.uk/guidance/ng229/chapter/Recommendations#use-of-cardiotocography-for-monitoring-during-labour',
  FIGO = 'https://doi.org/10.1016/j.ijgo.2015.06.020',
  LILLE = 'https://doi.org/10.3390/bios12090691';
const link = (href: string, text: string) =>
  h('a', { href, ...(href.startsWith('#') ? {} : { rel: 'noreferrer' }) }, text);

/** The birth of the first page, as staff could have seen it: without the electrode. */
export const LESSON = {
  clip: 'DopMHRTrain0157',
  from: 7015,
  to: 7185,
  judge: [7144, 7175] as [number, number],
  at: 7160,
};
/** What someone can see without any AI. The first two are described by the team that published the recordings, the third by guidance for maternity staff. */
const CLUES: { pin: Omit<Pin, 'n'>; title: string; text: string }[] = [
  {
    pin: { at: 7143, rate: 74 },
    title: 'The line breaks off and comes back.',
    text: 'When the belt finds a heart again, it may be the other one.',
  },
  {
    pin: { at: 7153, rate: 152 },
    title: 'It now runs along the mother’s pulse.',
    text: 'The belt may have found her. That is reason enough to check.',
  },
  {
    pin: { at: 7137, rate: null },
    title: 'It climbs during a contraction.',
    text: 'A mother’s heart typically speeds up then. A baby’s more often slows down.',
  },
];

export interface Round {
  clip: string;
  from: number;
  to: number;
  judge: [number, number];
  /** The second whose numbers the answer names. */ at: number;
  /** Open: the number was wrong, and nobody can say whose heart it was. */ truth: 'baby' | 'mother' | 'open';
  /** What the page answers to each guess. */ says: Record<Guess, string>;
  /** What the electrode showed, in one sentence. */ shows: (screen: number, baby: number) => string;
  /** The heading above it, where the birth teaches a doubt and no sure sign. */ tell?: string;
  why: string[];
  /** What stands beside it: what staff do, or why it matters. */ aside:
    'staff' | { title: string; text: () => Text };
}
/** Three other births, picked by hand after the test. One is a mix-up, one is the baby’s own slow heart, and in one the number was wrong and the cause stays open. */
export const ROUNDS: Round[] = [
  {
    clip: 'DopMHRTrain0198',
    from: 792,
    to: 1000,
    judge: [942, 981],
    at: 956,
    truth: 'mother',
    says: {
      mother: 'Right. It was most likely the mother’s.',
      baby: 'It was most likely the mother’s.',
      unsure: 'You were right to doubt it. It was most likely the mother’s.',
    },
    shows: (screen, baby) => `The monitor said ${screen}. The baby’s heart was at ${baby}.`,
    why: [
      'The line stops, comes back lower, and from then on it follows the mother’s pulse.',
      'The number itself looks normal. Nothing on the screen says that the baby’s heart has slowed down.',
    ],
    aside: 'staff',
  },
  {
    clip: 'DopMHRTrain0129',
    from: 2260,
    to: 2460,
    judge: [2380, 2420],
    at: 2396,
    truth: 'baby',
    says: {
      baby: 'Right. This really was the baby.',
      mother: 'No. This really was the baby.',
      unsure: 'This really was the baby.',
    },
    shows: (screen, baby) =>
      `The monitor said ${screen}, the electrode ${baby === screen ? 'too' : baby}. The baby’s heart had slowed down.`,
    why: [
      'The line falls away from the mother’s pulse and does not follow it. It never breaks off either, but that alone proves nothing.',
      'If you always say “the mother”, you miss this baby.',
    ],
    aside: {
      title: 'Why this one matters most',
      text: () => [
        'A slow heart can mean that a baby needs help fast. So if my AI doubts a low number, it never says “the mother”. It says: check whose it is. And it never says that a baby is fine.',
      ],
    },
  },
  {
    clip: 'DopMHRTrain0193',
    from: 1150,
    to: 1332,
    judge: [1286, 1318],
    at: 1313,
    truth: 'open',
    says: {
      mother: 'You were right to doubt it. The number was wrong.',
      baby: 'No. The number was wrong.',
      unsure: 'You were right to doubt it. The number was wrong.',
    },
    shows: (screen, baby) => `The monitor said ${screen}. The baby’s heart was at ${baby}.`,
    tell: 'Why you should doubt it',
    why: [
      'The line stops several times and comes back much higher. The mother’s sensor gave an impossible 240 here, or nothing at all, so nobody could compare the two.',
      'Only the electrode shows that the baby’s heart had slowed down. The number may be the mother’s pulse, last seen at 116. Or the monitor counted each slow beat twice: 149 is about double 75. Nobody can say which.',
    ],
    aside: {
      title: 'Either way, check',
      text: () => [
        'A slow heart was hidden behind a normal number. In the second stage of labour, the ',
        link(NICE, 'British guideline NG229'),
        ' warns that short rises of the heart rate are most likely the mother’s pulse (1.4.36). Here it could also be a double count. Both need the same check. My AI is not told the stage. It marks where to look, and a person decides.',
      ],
    },
  },
];
/** A stretch no electrode can check. */
export const OPEN = {
  clip: 'DopMHRTrain0125',
  from: 10150,
  to: 10340,
  judge: [10218, 10315] as [number, number],
  at: 10290,
};

/** What the visitor answered, as long as the tab is open. */
const given = new Map<number, Guess>();
/** Where nobody can say whose heart it was, every doubt is right. */
const right = (n: number): boolean =>
  ROUNDS[n].truth === 'open' ? given.has(n) && given.get(n) !== 'baby' : given.get(n) === ROUNDS[n].truth;
const LAST = ROUNDS.length + 1,
  /** The last page of all: what the AI goes by. */ APART = LAST + 1;

/** What staff do in doubt while the birth goes on. */
const bedside = () =>
  h(
    'div',
    {},
    h('h2', {}, 'What the British guideline asks staff to do'),
    h(
      'ul',
      { class: 'todo' },
      h('li', {}, 'Talk with the mother about the ways to check, and support her choice.'),
      h(
        'li',
        {},
        'Listen to the baby with a Pinard stethoscope, a simple ear trumpet, or feel her pulse while listening.',
      ),
      h('li', {}, 'Keep her pulse on the monitor the whole time.'),
      h(
        'li',
        {},
        'Look at the baby’s heart with ultrasound, or attach an electrode. Always with her pulse beside it: if the baby’s heart has stopped, the electrode can pick up hers.',
      ),
      h('li', {}, 'Still unsure, or no heartbeat found? Call an obstetrician or a senior midwife at once.'),
      h(
        'li',
        {},
        'In the second stage of labour, tell the two hearts apart at least every five minutes. If they may be confused, consider an electrode. If that can’t be done, the birth is sped up.',
      ),
    ),
    h('p', { class: 'source' }, link(NICE, 'Guideline NG229'), ', 1.4.6, 1.4.8 and 1.4.35.'),
  );

/** Learn three clues on one birth, use them on three others, and end where nobody can look up the answer. */
export async function spotView(
  root: HTMLElement,
  store: Store,
  signal: AbortSignal,
  asked: URLSearchParams,
): Promise<void> {
  const n = Math.max(0, Math.min(APART, Math.floor(Number(asked.get('step') ?? 0)) || 0));
  if (n === APART) return apartView(root, store, signal);
  const round = n >= 1 && n < LAST ? ROUNDS[n - 1] : null,
    what = round ?? (n ? OPEN : LESSON),
    clip = store.clip(what.clip),
    session = new Session(await store.recording(what.clip), store.delay, store.library.policy);
  if (signal.aborted) return;
  const answers = store.readings(what.clip, true);
  answers.catch(() => {});
  // The next birth is read while this one is on the screen.
  if (n < LAST) {
    const next = n + 1 === LAST ? OPEN.clip : ROUNDS[n].clip;
    void store.readings(next).catch(() => {});
  }
  const trace = new Trace(
      session,
      { from: what.from, to: what.to, judge: what.judge, secondStage: clip.secondStage ?? null },
      signal,
      round
        ? 'Curves of the monitor, the mother’s pulse and the contractions. The shaded part is the one to judge.'
        : 'Curves of the monitor, the mother’s pulse and the contractions.',
    ),
    head = h('h1', { tabindex: -1 }),
    sub = h('p', { class: 'lead' }),
    hands = h('div', { class: 'acts' }),
    after = h('div', { class: 'told' }),
    page = h(
      'section',
      { class: 'spot', 'data-step': n },
      h('div', { class: 'ask-line', role: 'status' }, head, sub),
      h('p', { class: 'stage-line' }, trace.stage()),
      trace.root,
      hands,
      after,
    );
  const put = (e: HTMLElement, ...t: Text) => e.replaceChildren(...t),
    go = (step: number, words: string, cls = 'solid') =>
      h('a', { class: cls, href: `#spot?step=${step}` }, words),
    /** Seconds of the judged part the AI and the alarm spoke up in. */
    counts = () => {
      const [a, z] = what.judge,
        drawn = session.drawn().slice(a, z),
        is = (k: string) => drawn.filter((d) => d === k).length;
      return {
        all: z - a,
        flagged: is('likely'),
        unsure: is('unclear'),
        rang: session.alarm.slice(a, z).filter(Boolean).length,
      };
    },
    noticed = (): string => {
      const c = counts(),
        ai = c.flagged
          ? `flagged ${c.flagged} of ${c.all} seconds${c.unsure > 5 ? ` and was unsure in ${c.unsure}` : ''}`
          : c.unsure
            ? `was unsure in ${c.unsure} of ${c.all} seconds`
            : 'had no doubt';
      return `In the shaded part my AI ${ai}. There a simulated monitor alarm ${c.rang ? `rang in ${c.rang}` : 'stayed quiet'}.`;
    };
  root.replaceChildren(page);

  if (!n) {
    put(head, 'Three things gave it away.');
    put(
      sub,
      'The monitor said 137 while the baby’s heart was at 61. This is what staff could have seen, without the sensor on the baby’s head.',
    );
    trace.mark(CLUES.map((c, k) => ({ ...c.pin, n: k + 1 })));
    showed(LESSON.clip, ...LESSON.judge);
    put(
      after,
      h(
        'ol',
        { class: 'clues' },
        ...CLUES.map((c, k) =>
          h(
            'li',
            {},
            h('b', { class: 'pin-n', 'aria-hidden': 'true' }, String(k + 1)),
            h('div', {}, h('h2', {}, c.title), h('p', {}, c.text)),
          ),
        ),
      ),
      h('div', { class: 'acts' }, go(1, 'Now try another birth')),
      h(
        'p',
        { class: 'source' },
        'These clues come from ',
        link(LILLE, 'the team that published the recordings'),
        ', from ',
        link(NICE, 'British'),
        ' and from ',
        link(FIGO, 'international guidance'),
        '. Each is a reason to check, not a proof. ',
        link('#spot?step=5', 'Does my AI use them too?'),
      ),
    );
    hands.remove();
    return;
  }

  if (round) {
    const reveal = async (guess: Guess, ms?: number) => {
      hands.remove();
      showed(round.clip, round.from, round.to);
      const { screen, baby } = session.numbers(round.at);
      put(head, round.says[guess]);
      put(sub, round.shows(screen, baby));
      const line = h('p', { class: 'noticed' }, 'My AI is still reading this birth.');
      const next = go(n + 1, n < ROUNDS.length ? 'Next birth' : 'And without an electrode?');
      put(
        after,
        h('div', { class: 'acts' }, next),
        h(
          'div',
          { class: 'two' },
          h(
            'div',
            {},
            h('h2', {}, round.tell ?? 'How you can tell'),
            ...round.why.map((t) => h('p', {}, t)),
            line,
            h(
              'p',
              { class: 'source' },
              'In my AI’s row, thick black means probably not the baby, thin grey means unsure. I chose these births by hand.',
            ),
          ),
          round.aside === 'staff'
            ? bedside()
            : h('div', {}, h('h2', {}, round.aside.title), h('p', {}, ...round.aside.text())),
        ),
      );
      // A double click on an answer must not run on to the next birth.
      next.classList.add('fresh');
      setTimeout(() => next.classList.remove('fresh'), 500);
      void answers.then(
        (r) => {
          if (signal.aborted) return;
          session.learn(r);
          line.textContent = noticed();
          trace.redraw();
        },
        () => {
          line.textContent = 'My AI could not read this recording.';
        },
      );
      await trace.reveal(signal, ms);
      if (!signal.aborted && ms !== 0) next.focus({ preventScroll: true });
    };
    put(head, 'Whose heartbeat is the monitor showing?');
    put(sub, `Another birth, ${n} of ${ROUNDS.length}. Look at the shaded part, then decide.`);
    const button = (words: string, g: Guess) =>
      h(
        'button',
        {
          type: 'button',
          class: g === 'unsure' ? 'plain' : 'solid',
          onclick: () => {
            given.set(n - 1, g);
            void reveal(g, calm() ? 0 : undefined);
          },
        },
        words,
      );
    put(
      hands,
      button('The baby’s', 'baby'),
      button('The mother’s', 'mother'),
      button('I can’t tell', 'unsure'),
    );
    const had = given.get(n - 1);
    if (had) await reveal(had, 0);
    return;
  }

  // The last one: what the tool is for.
  const done = ROUNDS.filter((_, k) => given.has(k)).length,
    hits = ROUNDS.filter((_, k) => right(k)).length,
    doubts = ROUNDS.filter((_, k) => !right(k) && given.get(k) === 'unsure').length;
  put(head, 'Here no electrode can tell you.');
  put(
    sub,
    done === ROUNDS.length
      ? `You judged ${hits === done ? `all ${done}` : `${hits} of ${done}`} births right${doubts ? ` and wanted to check ${doubts === 1 ? 'one more' : `${doubts} more`}` : ''}. `
      : '',
    'This electrode had been silent for ten minutes. Most births never have one. My AI is made for them.',
  );
  hands.remove();
  const line = h('p', { class: 'noticed' }, 'My AI is still reading this birth.');
  put(
    after,
    h(
      'div',
      { class: 'two' },
      h(
        'div',
        {},
        h('h2', {}, 'What my AI does'),
        line,
        h(
          'p',
          {},
          'Nobody can look up the truth here. But whoever goes back through this birth now knows which minutes to open first, what to look for and what to ask the team.',
        ),
        h(
          'div',
          { class: 'acts' },
          h('a', { class: 'solid', href: `#review?birth=${OPEN.clip}&at=${OPEN.at}` }, 'Review this birth'),
          h('a', { class: 'plain', href: `#spot?step=${APART}` }, 'What does my AI go by?'),
        ),
      ),
      bedside(),
    ),
  );
  void answers.then(
    (r) => {
      if (signal.aborted) return;
      session.learn(r);
      const c = counts();
      showed(OPEN.clip, ...OPEN.judge);
      line.textContent = `The number looks normal. My AI doubts it in ${c.flagged} of the ${c.all} shaded seconds, and a simulated monitor alarm rang in ${c.rang}.`;
      void trace.reveal(signal, 0);
    },
    () => {
      line.textContent = 'My AI could not read this recording.';
    },
  );
}

const SENSORS: { key: Sensor; name: string }[] = [
  { key: 'electrode', name: 'The baby’s electrode' },
  { key: 'mother', name: 'The mother’s pulse' },
  { key: 'toco', name: 'The contractions' },
];

interface Found {
  found: number;
}
/** The same question for all the design births: results/sensors.json. */
interface Sensors {
  'design births': Record<'everything' | 'without mother' | 'without toco' | 'without both', Found> & {
    births: number;
  };
}
/** One sentence about all the design births, so that nobody takes one half minute for the rule. */
function inAll(d: Sensors['design births'], gone: Sensor[]): string {
  const share = (x: Found) => `${Math.round(x.found * 100)}%`,
    full = share(d.everything),
    mother = gone.includes('mother'),
    toco = gone.includes('toco'),
    where = `Over all ${d.births} births I built it with`,
    // Without one of the two, these seconds answer otherwise than the births together.
    here = 'This half minute is an exception. ';
  if (mother && toco)
    return `${where}, the network finds ${share(d['without both'])} of the wrong seconds without both, instead of ${full}.`;
  if (mother)
    return `${here}${where}, her pulse matters most: without it the network finds ${share(d['without mother'])} of the wrong seconds instead of ${full}.`;
  if (toco)
    return `${here}${where}, the contractions hardly matter: without them the network finds ${share(d['without toco'])} of the wrong seconds, with them ${full}.`;
  return `${where}, the network finds ${full} of the wrong seconds.`;
}

/** Nobody can read a reason out of a neural network. But one can take a sensor away and see whether its answer changes. */
async function apartView(root: HTMLElement, store: Store, signal: AbortSignal): Promise<void> {
  const clip = store.clip(LESSON.clip),
    [a, z] = LESSON.judge,
    [all, recording] = await Promise.all([store.json<Sensors>('sensors'), store.recording(LESSON.clip)]),
    session = new Session(recording, store.delay, store.library.policy);
  if (signal.aborted) return;
  const trace = new Trace(
      session,
      { from: LESSON.from, to: LESSON.to, judge: LESSON.judge, secondStage: clip.secondStage ?? null },
      signal,
      'The curves of the first birth. The shaded part is the mix-up.',
    ),
    gone = trace.gone,
    count = h('b', { class: 'n' }, '…'),
    what = h('span', {}, ' flagged by my AI'),
    ticks = h('div', { class: 'ticks', 'aria-hidden': 'true' }),
    says = h('p', { class: 'finding', role: 'status' }),
    /** What holds for all the births the AI was built with. The half minute above was chosen. */
    overall = h('p', { class: 'overall' });
  showed(LESSON.clip, ...LESSON.judge);
  let first = 0,
    asked = 0;
  const update = async () => {
    const mine = ++asked,
      out = [...gone],
      { recording, readings } = await store.without(LESSON.clip, out);
    if (signal.aborted || mine !== asked) return;
    trace.session = new Session(recording, store.delay, store.library.policy, readings);
    const drawn = trace.session.drawn().slice(a, z),
      flagged = drawn.filter((d) => d === 'likely').length,
      unsure = drawn.filter((d) => d === 'unclear').length,
      suspects = readings.slice(a, z).filter((r) => r.p > store.library.policy.flag).length;
    if (!out.length) first = flagged;
    // Where nothing is flagged and everything is open, the number says what the boxes show.
    const open = !flagged && unsure > 0;
    count.textContent = String(open ? unsure : flagged);
    what.textContent = open ? ' where my AI is unsure' : ' flagged by my AI';
    ticks.replaceChildren(
      ...drawn.map((d) => h('i', { class: d === 'likely' ? 'look' : d === 'unclear' ? 'open' : '' })),
    );
    const only = out.length === 1 ? out[0] : null;
    says.textContent = !out.length
      ? 'With everything the monitor recorded. Take something away.'
      : only === 'electrode'
        ? flagged === first
          ? 'Nothing changes. My AI never uses the electrode, so it needs none to read a birth.'
          : ''
        : only === 'toco'
          ? `Without the contractions it flags ${flagged} instead of ${first}${unsure ? ` and is unsure in ${unsure}` : ''}.`
          : only === 'mother'
            ? `Without her pulse the network still suspects ${suspects} of the ${z - a} seconds. But I set a rule: without her number it may only say “unsure”. The alarm falls silent.`
            : `It flags ${flagged} instead of ${first}${unsure ? ` and is unsure in ${unsure}` : ''}.`;
    overall.textContent = inAll(all['design births'], out);
    void trace.reveal(signal, 0);
  };
  root.replaceChildren(
    h(
      'section',
      { class: 'spot apart', 'data-step': APART },
      h(
        'div',
        { class: 'ask-line' },
        h('h1', { tabindex: -1 }, 'What does my AI go by? Take a sensor away.'),
        h(
          'p',
          { class: 'lead' },
          'A neural network can’t name its reasons. But I can test what changes its answer. It reads the whole birth again each time, here in your browser.',
        ),
      ),
      h(
        'div',
        { class: 'switches', role: 'group', 'aria-label': 'Sensors' },
        ...SENSORS.map(({ key, name }) => {
          const box = h('input', { type: 'checkbox', role: 'switch', checked: true });
          box.addEventListener('change', () => {
            if (box.checked) gone.delete(key);
            else gone.add(key);
            void update();
          });
          return h('label', { class: `switch ${key}` }, box, h('span', {}, name));
        }),
      ),
      h(
        'div',
        { class: 'answer' },
        h('p', { class: 'score' }, count, ` of the ${z - a} shaded seconds`, what),
        ticks,
        says,
        overall,
      ),
      trace.root,
      h(
        'p',
        { class: 'source' },
        'A black box is a second my AI flagged, a striped one is “unsure”. I chose this half minute. For the 25 births, my AI’s limit was set so that it raised as many false flags as the simulated alarm. It reads about eleven minutes of the monitor’s number, the mother’s pulse and the contractions, and nothing else.',
      ),
      h(
        'div',
        { class: 'acts' },
        h('a', { class: 'solid', href: '#evidence' }, 'How often is it right?'),
        h('a', { class: 'plain', href: '#review' }, 'Review a whole birth'),
      ),
    ),
  );
  await update();
}
