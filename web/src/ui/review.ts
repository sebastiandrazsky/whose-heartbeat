import { brokeOff, spedUp, stageAt } from '../core/clues';
import {
  fits,
  LEAST,
  SAYS,
  toCsv,
  truthOf,
  type Check,
  type Decision,
  type Fit,
  type Judged,
  type Suspect,
} from '../core/moments';
import { missing, why, type State } from '../core/record';
import { Session } from '../core/session';
import type { Store } from '../core/store';
import { list as births, opened } from './archive';
import { calm, h, run } from './dom';
import { filled, OFFERED, UNSEEN } from './example';
import { Instrument, said } from './instrument';
import { answer, carried, keep, review, showed, wasShown, whatStays } from './kept';
import { Player } from './player';
import { clock } from './plot';
import { meanings, STATES, tally, Whole, trace } from './record';
import { count } from './tail';
import {
  agreed,
  beyond,
  brief,
  hers,
  hid,
  listed,
  long,
  many,
  moments,
  ONLY_ASKS,
  onlyUnsure,
  ONLY_BELIEF,
  opens,
  reply,
  seenBefore,
  slowInAll,
  slowParts,
  slowThen,
  stale,
} from './words';

interface Tested {
  births: number;
  five_minute_record: {
    model: Record<'look again' | 'told apart' | 'not told apart', { blocks: number; with_a_mixup: number }>;
  };
}
/** A moment of the record: one the AI listed, or one the electrode shows to be wrong and the AI did not list. */
interface Item extends Suspect {
  missed?: true;
}
const WORDS: Record<Decision, string> = {
  mother: 'the mother’s',
  baby: 'the baby’s',
  neither: 'neither',
  changed: 'it changed',
  unclear: 'can’t tell',
};

/** The columns with the numbers of one second: the one the picture marks. */
const MARKED = ['Screen', 'Mother', 'Electrode'].map((t) => `${t}, at\u00a0the\u00a0mark`);

/** The seconds behind that answer. */
function counted(c: Check): string {
  if (truthOf(c) === 'none') return '';
  const close = c.read - c.wrong - c.right,
    part = [
      c.wrong && `${c.wrong} not the baby`,
      c.right && `${c.right} the baby`,
      close && `${close} too close to call`,
    ].filter(Boolean) as string[];
  const twice =
    c.times === 1
      ? ''
      : c.times === 2
        ? ' Where it was wrong, the number was mostly about twice the baby’s: the belt may have counted one heart twice.'
        : ' Where it was wrong, the number was mostly about half the baby’s: the belt may have missed every second beat.';
  return `Of the ${c.read} seconds the electrode could check: ${part.join(', ')}.${twice} `;
}
const near = (c: Check) =>
  c.met >= 5 ? ` The screen was within 10 beats of the mother’s pulse in ${c.near} of ${c.met} seconds.` : '';

/** One whole birth: the record in boxes of five minutes, and every doubtful moment to decide on. The AI's reasons and the electrode follow after the decision. */
export async function reviewView(
  root: HTMLElement,
  store: Store,
  signal: AbortSignal,
  asked: URLSearchParams,
): Promise<void> {
  const id = asked.get('birth')!,
    own = opened.find((o) => o.id === id),
    n = store.library.clips.findIndex((c) => c.id === id);
  if (!own && n < 0) {
    try {
      births.waiting = sessionStorage.getItem(`name ${id}`) ?? '';
    } catch {
      /* no storage, no hint */
    }
    location.replace('#review');
    return;
  }
  births.own = !!own;
  const name = own?.name ?? `Birth ${n + 1}`;
  root.replaceChildren(
    h(
      'div',
      { class: 'review' },
      h(
        'header',
        { class: 'part head' },
        h('h1', {}, name),
        h('p', { class: 'state', role: 'status' }, 'Reading the whole recording.'),
      ),
    ),
  );
  let session: Session;
  if (own)
    session = own.session ??= new Session(
      own.recording,
      store.delay,
      store.library.policy,
      await store.read(own.recording),
    );
  else {
    const [recording, readings] = await Promise.all([store.recording(id), store.readings(id, true)]);
    session = new Session(recording, store.delay, store.library.policy, readings);
  }
  const [marks, tested] = await store
      .json<Tested>('experiments')
      .then((t) => [t.five_minute_record.model, t.births] as const)
      .catch(() => [null, 0] as const),
    held =
      marks &&
      (Object.fromEntries(
        (['look', 'open', 'clear'] as const).map((s) => {
          const c = marks[({ look: 'look again', open: 'not told apart', clear: 'told apart' } as const)[s]];
          return [
            s,
            `In a check on ${tested} births, ${c.with_a_mixup} of ${c.blocks} such boxes held 15 or more wrong seconds in total.`,
          ];
        }),
      ) as Record<State, string>);
  if (signal.aborted) return;

  const key = own?.key ?? id;
  /** What the page shows and changes. With the example it is a copy, and the first change makes the copy the visitor's own. */
  let kept = review(key),
    { decided } = kept;
  const deaf = session.deaf(),
    seconds = session.recording.seconds,
    minutes = Math.round(seconds / 60);
  const blocks = session.record(),
    all: Item[] = session.moments(),
    checks = new Map<number, Check>(),
    check = (m: Item) => {
      let c = checks.get(m.from * 1e5 + m.to);
      if (!c) checks.set(m.from * 1e5 + m.to, (c = session.check(m)));
      return c;
    };
  /** When the second stage of labour began, as the data set notes it. */
  const began = n < 0 ? null : store.library.clips[n].secondStage,
    stage = (t: number) => {
      const s = stageAt(t, began);
      return s ? `, in the ${s} stage of labour` : '';
    };
  const on = session.recording.electrode.reduce((n, v) => n + (v > 0 ? 1 : 0), 0) / 4,
    electrode = on > 0,
    dark = blocks.filter((b) => b.state === 'open');
  /** The listed moments, and the wrong ones outside the list. */
  const unsure = all.filter((m) => !m.sure).length;
  const some = all.filter((m) => m.sure),
    pick = () => ((kept.more ?? deaf) ? all : all.filter((m) => m.sure || decided.has(m.from)));
  let list: Item[] = pick(),
    gaps: Item[] = [],
    kin: Item[] = [],
    stray = 0,
    now: Item | null = null,
    job = 0,
    again = false;
  function leftOut(): void {
    const outside = (from: Item[]) => {
      const o = electrode ? session.outside(from) : { seconds: 0, stretches: [] };
      return {
        seconds: o.seconds,
        items: o.stretches.map((g) => {
          const m: Item = { ...g, at: Math.floor((g.from + g.to) / 2), screen: 0, sure: true, missed: true };
          m.at = check(m).at;
          return m;
        }),
      };
    };
    const o = outside(list);
    stray = o.seconds;
    kin = o.items;
    // A decision made while the other list was open stays in the record.
    gaps = [...kin];
    if (unsure)
      for (const m of [some, all].flatMap((l) => outside(l).items))
        if (decided.has(m.from) && ![...list, ...gaps].some((x) => x.from === m.from)) gaps.push(m);
    gaps.sort((a, b) => a.from - b.from);
  }
  /** What the AI did say inside a moment it did not list. A few flagged seconds are not enough for a moment of its own. */
  const drawn = session.drawn(),
    noted = (m: Item): [number, number] => {
      let flags = 0,
        doubts = 0;
      for (let t = m.from; t < m.to; t++) {
        if (drawn[t] === 'likely') flags++;
        else if (drawn[t] === 'unclear') doubts++;
      }
      return [flags, doubts];
    };
  /** The same in a few words, for the record. */
  const unlisted = ([flags, doubts]: [number, number]) =>
    flags || doubts
      ? `${[flags && `flagged ${flags} s`, doubts && `unsure ${doubts} s`].filter(Boolean).join(', ')}, not listed`
      : 'flagged nothing';
  /** The AI's words about a listed moment, for the sentence and for the table. The number of second `shown` stands beside them. */
  const words = (m: Item, shown: number) => said(session.about(m.at, shown));
  leftOut();
  const left = () => list.filter((m) => !decided.has(m.from)),
    leftOver = () => gaps.filter((m) => !decided.has(m.from));
  /** A moment the AI left out shows the electrode, and may touch one that is still open. So these come when the list is done. */
  const shown = (): Item[] => [...list, ...(left().length ? gaps.filter((m) => decided.has(m.from)) : gaps)];

  // An answer from the first page counts here too, and nobody is asked the same question twice.
  const from1 = carried.get(id),
    within = (m: Item) => !!from1 && from1.at >= m.from && from1.at < m.to,
    seen = list.find(within),
    target = seen ?? gaps.find(within);
  let handed = false,
    /** It was about a moment the AI left out. That one comes at the end, so the review still opens like any other. */
    aside = false;
  if (from1?.decision && target && !decided.has(target.from)) {
    decided.set(target.from, answer(from1.decision, undefined, from1.seen));
    keep(key, kept);
    handed = target === seen;
    aside = !handed;
  }
  carried.delete(id);
  const canCheck = (m: Item) => check(m).read >= LEAST,
    /** Its answers were on the screen before: on the first page, in the replay, or in the finished record. A moment the AI left out shows the electrode to everyone. */
    knew = (m: Item) => !m.missed && wasShown(key, m.from, m.to);
  /** The first open moment, if possible one the electrode can answer, and one whose answers nobody has seen. */
  const opening = () =>
    left().find((m) => !knew(m) && canCheck(m)) ?? left().find(canCheck) ?? left()[0] ?? list[0];
  const at = Number(asked.get('at')),
    /** The moment to which the page itself leads whoever wants a birth they have not seen. */
    picked =
      id === UNSEEN.birth && at === UNSEEN.at && !decided.size
        ? list.find((m) => at >= m.from && at < m.to)
        : undefined;
  // It opens with that answer, and the way on leads to the next open moment.
  const first = handed && seen ? seen : (picked ?? opening());
  /** The review starts where the electrode can answer, and comes back to the moments before that at the end. Whoever sees "Moment 7 of 11" first has to know why. */
  const about = (m: Item) => ({ n: list.indexOf(m) + 1, known: knew(m), can: canCheck(m) });
  let returned: Item | null = null;
  /** Whoever has seen all the answers here that an electrode could check can still decide first in another birth. */
  const offers = () =>
    id !== UNSEEN.birth &&
    !wasShown(UNSEEN.birth) &&
    !review(UNSEEN.birth).decided.size &&
    stale(left().map(about));
  const another = (cls?: string) =>
    h('a', { class: cls ?? null, href: OFFERED }, 'Review a birth you have not seen');
  function order(m: Item): (Node | string)[] {
    if (m === returned) {
      const some = [m];
      for (const x of list.slice(list.indexOf(m) + 1))
        if (decided.has(x.from) || canCheck(x)) break;
        else some.push(x);
      return [
        `Now ${moments(some.map((x) => about(x).n))}. No electrode can check ${some.length === 1 ? 'it' : 'them'}. `,
      ];
    }
    if (m !== first || (decided.size && !handed && !aside) || decided.size > 1) return [];
    const said = opens(about(m), handed, left().map(about), m === picked);
    if (!said) return [];
    // While the question is open, the buttons are its answers. After it the way to the other birth is a button too.
    return offers() && !decided.has(m.from) ? [`${said} `, another(), '. '] : [`${said} `];
  }
  const example = asked.has('example');
  if (example) {
    decided = filled(id, decided, [...list, ...gaps]);
    kept = { ...kept, decided };
    if ([...decided.values()].some((k) => k.example)) showed(key, 0, seconds);
  }

  const plot = new Instrument(session, (s) => player.seek(s), signal);
  plot.whole = () => now && [now.from, now.to];
  plot.view = {
    from: 0,
    at: 0,
    pen: 0,
    truth: true,
    electrode: false,
    words: 'column',
    live: false,
    line: 1,
    fall: 1,
    toco: true,
  };
  const player = new Player(
    plot,
    () => {
      refresh();
      if (lookedAt()) sheet();
    },
    signal,
  );
  const whole = new Whole(
    session,
    blocks,
    (b) => {
      const m =
        list.find((x) => x.at >= b.from && x.at < b.to) ?? list.find((x) => x.from < b.to && x.to > b.from);
      if (m) go(m, Math.max(b.from, Math.min(b.to - 1, check(m).at)));
      else look(Math.floor((b.from + b.to) / 2));
    },
    (s) => look(s),
    signal,
  );

  /** Shows a second that belongs to no moment of the record, or the moment it belongs to. */
  function look(second: number): void {
    player.pause();
    job++;
    const m = shown().find((x) => second >= x.from && second < x.to);
    if (m) return go(m, second);
    // In a box to look at again, a tap leads to its nearest moment. The rest of the box shows nothing to decide.
    const b = blocks.find((x) => second >= x.from && second < x.to),
      near =
        b?.state === 'look'
          ? list
              .filter((x) => x.from < b.to && x.to > b.from)
              .sort(
                (p, q) => Math.abs((p.from + p.to) / 2 - second) - Math.abs((q.from + q.to) / 2 - second),
              )[0]
          : undefined;
    if (near) return go(near);
    now = null;
    show(second, true);
    if (lookedAt()) sheet();
  }
  function peek(k: number): void {
    const b = dark[k];
    lookedAt(); // the box that is on the chart until now
    now = null;
    player.pause();
    job++;
    show(Math.floor((b.from + b.to) / 2), true);
    lookedAt();
    sheet();
  }
  /** A box the AI can’t tell counts as looked at, whether a button, a click or the slider led there. Tells if it is a new one. */
  function lookedAt(): boolean {
    const b = dark.find((x) => plot.view.at >= x.from && plot.view.at < x.to);
    if (now || !b || kept.looked.has(b.from)) return false;
    // A look is no change to the example. The visitor's own review shares this list and is stored without the rest.
    kept.looked.add(b.from);
    keep(key, review(key));
    return true;
  }
  function show(wanted: number, answered: boolean, from = plot.around(wanted)): void {
    const second = Math.max(0, Math.min(seconds - 1, wanted));
    plot.set({
      from: Math.max(0, Math.min(seconds - plot.span, from)),
      at: second,
      electrode: answered,
      asking: !!now && !answered,
      covered: [...left(), ...(left().length ? leftOver() : [])]
        .filter((m) => m !== now)
        .map((m) => [m.from, m.to]),
      moment: now ? [now.from, now.to] : null,
      words: 'column',
      live: false,
      line: 1,
      fall: 1,
    });
    plot.set({ pen: plot.end });
    plot.redraw();
    refresh();
  }
  /** Every moment opens with the same second, and that second's numbers stand in the record. */
  function go(m: Item, at = check(m).at, move = true): void {
    player.pause();
    job++;
    now = m;
    again = false;
    if (m !== returned) returned = null;
    // The address keeps the second, so that a reload comes back to this moment. A file of the visitor's own has no address.
    if (move && asked.has('birth'))
      history.replaceState(
        null,
        '',
        `#review?birth=${encodeURIComponent(id)}${example ? '&example=1' : ''}&at=${at}`,
      );
    show(
      at,
      !!m.missed || decided.has(m.from),
      Math.min(plot.around(at), Math.max(m.from - 15, at - plot.span * 0.8)),
    );
    sheet();
    if (move) clear();
  }
  /** The answers stay at the lower edge of a small window. If they cover the chart, the page moves up until both can be seen. */
  function clear(fast = calm()): void {
    const over = plot.root.getBoundingClientRect().bottom - talk.parentElement!.getBoundingClientRect().top;
    if (getComputedStyle(talk.parentElement!).position === 'sticky') {
      if (over > 0) scrollBy({ top: over + 4, behavior: fast ? 'instant' : 'smooth' });
      return;
    }
    // On a very small phone the answers stand below the chart. The page moves up until they show, as long as the chart stays in view.
    const below =
        Math.max(0, ...[...acts.children].map((e) => e.getBoundingClientRect().bottom)) + 8 - innerHeight,
      by = Math.min(below, plot.root.getBoundingClientRect().top - 4);
    if (innerWidth < 760 && by > 0) scrollBy({ top: by, behavior: fast ? 'instant' : 'smooth' });
  }
  /** After a decision a phone shows the curves with both numbers, and below them the beginning of the answer. Where not everything fits, the curves come first. */
  function face(): void {
    if (innerWidth >= 760) return clear();
    const { top, bottom } = plot.root.getBoundingClientRect(),
      dock = talk.parentElement!,
      hidden =
        getComputedStyle(dock).position === 'sticky'
          ? bottom - dock.getBoundingClientRect().top + 4
          : what.getBoundingClientRect().top + 30 - innerHeight,
      // Nothing is drawn in the uppermost pixels of the chart, so on a low phone they may leave the window.
      by = top < -22 ? top - 8 : Math.min(top + 22, Math.max(0, hidden));
    if (Math.abs(by) > 1) scrollBy({ top: by, behavior: calm() ? 'instant' : 'smooth' });
  }
  const step = (d: number) => {
    const walk = shown(),
      k = now ? walk.indexOf(now) : -1,
      next = now
        ? walk[k + d]
        : d > 0
          ? list.find((m) => m.from > plot.view.at)
          : list.filter((m) => m.from < plot.view.at).at(-1);
    if (next) go(next);
  };

  async function decide(d: Decision): Promise<void> {
    if (!now || (decided.has(now.from) && !again)) return;
    const m = now,
      before = decided.get(m.from),
      mine = ++job,
      t = plot.view.at,
      n = session.numbers(t),
      here = t >= m.from && t < m.to && n.screen > 0 && (n.baby > 0 || check(m).read < LEAST);
    decided.set(m.from, answer(d, before, knew(m)));
    keep(key, kept);
    again = false;
    if (before || m.missed) {
      sheet();
      refresh();
      focusOn();
      face();
      return;
    }
    player.pause();
    show(here ? t : check(m).at, true, plot.view.from);
    plot.set({ line: 0 });
    sheet();
    focusOn();
    face();
    await run(
      900,
      (p) => {
        if (mine === job) plot.set({ line: 1 - (1 - p) ** 2 });
      },
      signal,
    );
    if (mine === job && !signal.aborted) {
      plot.set({ line: 1 });
      refresh();
    }
  }

  const where = h('p', { class: 'where' }),
    what = h('p', { class: 'what', role: 'status', tabindex: -1 }),
    because = h('p', { class: 'where because' }),
    talk = h('div', { class: 'talk' }, where, what, because),
    acts = h('div', { class: 'acts' }),
    play = h('button', { type: 'button', class: 'outlined', onclick: () => player.toggle() }, 'Play');
  const wider = h(
    'button',
    {
      type: 'button',
      class: 'plain wider',
      onclick: () => {
        plot.zoom = plot.zoom === 1 ? 4 : 1;
        wider.textContent = plot.zoom === 1 ? 'Wider view' : 'Closer view';
        player.pause();
        if (now) go(now, plot.view.at);
        else show(plot.view.at, plot.view.electrode);
      },
    },
    'Wider view',
  );
  /** What each button does now. A button that stays on the page with the same words can still get a new task. */
  const tasks = new WeakMap<Element, () => void>();
  let turned = 0;
  const button = (label: string, cls: string, does: () => void, key?: string) => {
    const b = h(
      'button',
      {
        type: 'button',
        class: cls,
        onclick: (e: MouseEvent) => {
          // The way on stands where the answers were. The second half of a double click must not press what has just come there.
          if (e.detail > 1 && acts.contains(b) && performance.now() - turned < 500) return;
          tasks.get(b)!();
        },
        'aria-keyshortcuts': key,
      },
      label,
      key ? h('kbd', { 'aria-hidden': 'true' }, key) : null,
    );
    tasks.set(b, does);
    return b;
  };
  const back = button('Previous', 'plain', () => step(-1), 'P'),
    skip = button('Skip', 'plain', () => step(1), 'N');
  const choose = (
    [
      ['baby', 'The baby’s', 'B'],
      ['mother', 'The mother’s', 'M'],
      ['neither', 'Neither', 'X'],
      ['changed', 'It changed', 'C'],
      ['unclear', 'I can’t tell', 'U'],
    ] as const
  ).map(([d, label, key]) =>
    button(
      label,
      'outlined',
      () => {
        void decide(d);
      },
      key,
    ),
  );
  /** The one way forward: the next open moment, then what the AI left out, then the record. */
  function forward(cls = 'solid'): HTMLElement {
    const key = cls === 'solid' ? 'Enter' : undefined;
    const open = left(),
      over = leftOver();
    // First the moments the electrode can answer, then the rest.
    const after = (some: Item[]) => {
      const can = some.filter((m) => check(m).read >= LEAST),
        pool = can.length ? can : some;
      return pool.find((m) => m.from > (now?.from ?? plot.view.at)) ?? pool[0];
    };
    if (open.length)
      return button(
        now ? `Next, ${open.length} to decide` : `Go on, ${open.length} to decide`,
        cls,
        () => {
          const next = after(open);
          if (now && next.from < now.from && !canCheck(next) && list.some(canCheck)) returned = next;
          go(next);
        },
        key,
      );
    if (over.length)
      return button(
        now?.missed
          ? `Next, ${over.length} to decide`
          : `See ${many(over.length, 'moment')} the electrode adds`,
        cls,
        () => go(now?.missed ? after(over) : over[0]),
        key,
      );
    return h(
      'a',
      {
        class: cls,
        href: '#sheet',
        onclick: (e: Event) => {
          e.preventDefault();
          record.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
          title.focus({ preventScroll: true });
        },
      },
      'See the record',
    );
  }
  function refresh(): void {
    const v = plot.view,
      d = now ? decided.get(now.from) : undefined,
      open = left(),
      walk = shown(),
      k = now ? walk.indexOf(now) : -1;
    play.textContent = player.playing ? 'Pause' : 'Play';
    whole.show(v.from, plot.end, v.at, open.length === 0 && list.length > 0);
    back.hidden = !now;
    skip.hidden = !now || (!!d && !again);
    back.disabled = k <= 0;
    skip.disabled = k >= walk.length - 1;
    because.textContent = '';
    talk.classList.remove('open');
    talk.classList.toggle('on', !!now);
    if (!now) {
      hint(null);
      const b = blocks.find((x) => v.at >= x.from && v.at < x.to) ?? blocks.at(-1)!,
        k = dark.indexOf(b);
      where.textContent = `${clock(b.from)} to ${clock(b.to)}: ${STATES[b.state]}`;
      what.textContent = `${why(b)}${list.length ? '' : unsure ? ` Without a number from the mother’s sensor the AI is unsure. It has ${many(unsure, 'possible moment')}, and you can list them below.` : ' In this birth there is no moment to look at again.'}`;
      if (k >= 0)
        because.textContent = `Box ${k + 1} of ${dark.length} that the AI can’t tell.${k === dark.length - 1 && dark.length > 1 ? ' That is the last one.' : ''}`;
      const more = k >= 0 && k < dark.length - 1;
      swap([
        more ? button('Next box', 'solid', () => peek(k + 1), 'Enter') : forward(),
        ...(k > 0 ? [button('Box before', 'outlined', () => peek(k - 1))] : []),
        ...(more ? [forward('outlined')] : []),
      ]);
      return;
    }
    const c = check(now),
      weak = now.missed && all.some((m) => !list.includes(m) && m.from < now!.to && m.to > now!.from),
      [flags, doubts] = now.missed ? noted(now) : [0, 0];
    const place = now.missed
      ? `Not on the AI’s list: ${long(now.to - now.from)} from ${clock(now.from)}`
      : `Moment ${k + 1} of ${list.length}: ${long(now.to - now.from)} from ${clock(now.from)}`;
    where.textContent = place + stage(now.at ?? now.from);
    hint(d && !again ? now : null);
    if (!d || again) {
      const begins = order(now);
      // What is said about the order of the moments stands with their number. Beside the question stands only what helps to answer it.
      if (begins.length && !again && !now.missed && !knew(now)) where.append('. ', ...begins);
      talk.classList.add('open');
      what.textContent = now.missed
        ? `In ${c.wrong} of ${c.read} seconds the electrode does not match. Whose heartbeat was on the screen?`
        : 'Whose heartbeat was on the screen?';
      because.replaceChildren(
        ...(again
          ? [
              `${now.missed ? '' : `You have seen ${canCheck(now) ? 'the electrode' : 'the AI’s answer'}. `}${whatStays(d!)}`,
            ]
          : now.missed
            ? [`The screen showed ${c.screen}, the electrode ${c.baby}.${near(c)}`]
            : knew(now)
              ? begins.length
                ? begins
                : ['You have seen the answer before. The record will say so.']
              : [
                  c.met < LEAST
                    ? ONLY_BELIEF
                    : 'Black is the monitor, dotted the mother’s pulse. Decide first. ',
                  h(
                    'span',
                    { class: 'routine' },
                    `Then the simulated alarm${c.read >= LEAST ? ', my AI and the electrode' : ' and my AI'} answer.`,
                  ),
                ]),
      );
      swap(choose);
      return;
    }
    const reason =
      near(c) ||
      ` ${session.reason(now.at) ?? (c.met < 5 ? 'The mother’s sensor gave almost no number here.' : 'Nothing simple in the numbers explains it.')}`;
    const kind = truthOf(c),
      slow = kind === 'wrong' || kind === 'part' ? slowThen(c) : '';
    const ai = words(now, v.at >= now.from && v.at < now.to ? v.at : c.at),
      n = count(session, now.from, now.to);
    // Three answers side by side: the person's, the electrode's and the AI's.
    what.replaceChildren(
      `${d.example ? 'The example says' : 'You decided'}: ${WORDS[d.decision]}. ${reply(d.decision, c, now.to - now.from)} ${now.missed ? '' : `My AI: ${ai.replace(/[^?]$/, '$&.')} `}`,
      ...(slow ? [h('span', { class: 'slow' }, slow)] : []),
    );
    const rest =
      counted(c) +
      (now.missed
        ? `${weak ? 'The AI flagged part of it, but without a number from the mother’s sensor. Such moments can be listed below.' : flags ? `The AI flagged ${flags} of these ${now.to - now.from} seconds, too few for its list${doubts ? `, and was unsure in ${doubts}` : ''}.` : doubts ? `The AI flagged nothing here and was unsure for ${long(doubts)}.` : 'The AI flagged nothing here.'}${near(c)}`
        : `${ai.endsWith('?') ? ONLY_ASKS : !now.sure && !n.flagged ? onlyUnsure(n) : `My AI flagged ${n.flagged === n.seconds ? `all ${n.seconds}` : `${n.flagged || 'none'} of these ${n.seconds}`} seconds, the simulated alarm ${n.alarm || 'none'}.`}${reason}`);
    // Where the review opens with an answer from the first page, that page has just told the counts. So here stands only what comes next.
    const begins = handed && now === seen ? order(now) : [];
    because.replaceChildren(
      ...(handed && now === seen ? ['This was your answer on the first page. ', ...begins] : []),
      ...(begins.length ? [] : [rest]),
    );
    swap([
      forward(),
      ...(begins.length && offers() ? [another('outlined offer')] : []),
      ...(left().length
        ? [
            h(
              'a',
              {
                class: 'plain so-far',
                href: '#sheet',
                onclick: (e: Event) => {
                  e.preventDefault();
                  record.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
                  title.focus({ preventScroll: true });
                },
              },
              'The record so far',
            ),
          ]
        : []),
      h(
        'a',
        {
          class: 'plain so-far',
          href: '#hints',
          onclick: (e: Event) => {
            e.preventDefault();
            hints.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' });
            hints.querySelector('h3')!.focus({ preventScroll: true });
          },
        },
        'How to notice it',
      ),
      button('Change', 'plain', () => {
        again = true;
        refresh();
      }),
    ]);
  }
  /** Under the buttons, once a moment is decided: what the curves showed there, and what staff do when they are not sure. */
  const notice = h('ul'),
    hints = h(
      'section',
      { class: 'part hints', hidden: true, id: 'hints' },
      h('div', {}, h('h3', { tabindex: -1 }, 'How to notice it'), notice),
      h(
        'div',
        {},
        h('h3', {}, 'What the British guideline asks staff to do'),
        h(
          'p',
          {},
          'Talk with the mother about the ways to check, and support her choice. Listen to the baby with a Pinard stethoscope, a simple ear trumpet, or feel her pulse while listening. Keep her pulse on the monitor. Look with ultrasound, or attach an electrode, always with her pulse beside it: if the baby’s heart has stopped, the electrode can pick up hers. Still unsure, or no heartbeat found? Call an obstetrician or a senior midwife at once. In the second stage of labour, tell the two hearts apart at least every five minutes. If they may be confused, consider an electrode. If that can’t be done, the birth is sped up. ',
          h(
            'a',
            {
              href: 'https://www.nice.org.uk/guidance/ng229/chapter/Recommendations#use-of-cardiotocography-for-monitoring-during-labour',
              rel: 'noreferrer',
            },
            'NG229',
          ),
          ', 1.4.6, 1.4.8 and 1.4.35. ',
          h('a', { href: '#spot' }, 'Practise it'),
        ),
      ),
    );
  function hint(m: Item | null): void {
    hints.hidden = !m;
    if (!m) return;
    const c = check(m),
      b = brokeOff(session, m.from, m.to),
      // Her pulse was somewhere else nearly all the time. That speaks against her heart, but not for the number.
      apart = c.met >= LEAST && c.near * 4 <= c.met;
    notice.replaceChildren(
      ...[
        b &&
          `The line broke off at ${clock(b.at)} and came back ${b.quiet > 20 ? `${b.quiet} seconds later, ` : ''}${Math.abs(b.jump)} beats ${b.jump > 0 ? 'higher' : 'lower'}.${apart ? '' : ' It may have found the other heart.'}`,
        c.met < LEAST
          ? 'The mother’s sensor gave almost no number, so the two hearts could not be compared.'
          : `The number was within 10 beats of the mother’s pulse in ${c.near} of ${c.met} seconds.${apart ? ' So it was probably not her pulse. The number can still be wrong: a monitor can count one heart twice.' : ''}`,
        stageAt(m.from, began) === 'second' &&
          (c.met >= LEAST && c.near * 2 >= c.met && spedUp(session, m.from, m.to)
            ? 'The number rose for a while, in the second stage of labour. The guideline warns that such short rises are most likely the mother’s pulse, and asks staff to check (NG229, 1.4.36).'
            : 'This was the second stage of labour, when her heart is more easily mistaken for the baby’s (NG229, 1.4.7).'),
      ]
        .filter((t) => !!t)
        .map((t) => h('li', {}, t as string)),
    );
  }
  /** Changes the buttons only when they are different ones, and keeps the keyboard where it was. */
  function swap(next: HTMLElement[]): void {
    if (
      next.length === acts.childElementCount &&
      next.every(
        (e, k) =>
          e.textContent === acts.children[k].textContent && e.className === acts.children[k].className,
      )
    ) {
      next.forEach((e, k) => {
        const does = tasks.get(e);
        if (does) tasks.set(acts.children[k], does);
      });
      return;
    }
    const had = acts.contains(document.activeElement);
    acts.replaceChildren(...next);
    acts.classList.add('calm');
    turned = performance.now();
    if (had) focusOn();
  }
  // The mouse still rests where the last answer was. Its button should not look chosen before the mouse moves again.
  acts.addEventListener('pointermove', () => acts.classList.remove('calm'));
  /** The keyboard goes to the way forward. While a question is open it goes to the question, so that no key answers it by accident. */
  function focusOn(): void {
    (talk.classList.contains('open') ? what : (acts.firstElementChild as HTMLElement | null))?.focus({
      preventScroll: true,
    });
  }

  const title = h('h2', { tabindex: -1 }, 'The record of this birth'),
    rows = h('tbody'),
    record = h('section', { class: 'part sheet', id: 'sheet' }),
    sum = h('p', { class: 'sum' }),
    danger = h('p', { class: 'sum danger' }),
    inAll = h('p', { class: 'also' }),
    /** The AI doubts a number. That a slow heart was behind it is known from the electrode alone. */
    limit = h(
      'p',
      { class: 'also quiet' },
      electrode
        ? `That the screen hid a slow heart is shown by the electrode on the baby’s head. It gave numbers for ${Math.round(on / 60)} of the ${minutes} minutes.`
        : 'Whether the screen hid a slow heart is shown by an electrode on the baby’s head. This recording has none.',
    ),
    rest = h('p', { class: 'also quiet' }),
    note = h(
      'p',
      { class: 'example', id: 'example', hidden: true },
      h('span'),
      h('span', { class: 'do' }, 'Clear them to decide yourself. '),
      h('button', { type: 'button', class: 'plain', onclick: () => clearExample() }, 'Clear the example'),
    ),
    notes = h('div', { class: 'notes' });
  const jump = (s: number, does: () => void) =>
    h(
      'button',
      {
        type: 'button',
        class: 'plain',
        onclick: () => {
          does();
          plot.root.scrollIntoView({ block: 'center' });
        },
      },
      clock(s),
    );
  /** Date and time of a second, once the reviewer has said when the recording began. The day is only named when it is another one. */
  const stamp = (s: number) => {
    const began = Date.parse(`${kept.began}Z`);
    return Number.isNaN(began) ? '' : new Date(began + s * 1000).toISOString().slice(0, 19).replace('T', ' ');
  };
  const time = (s: number) => {
    const t = stamp(s);
    return (
      t &&
      `${t.slice(11)}${t.slice(0, 10) === kept.began.slice(0, 10) ? '' : ` on ${new Date(`${t.slice(0, 10)}T00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`}`
    );
  };
  const judged = (): Judged[] =>
    shown()
      .sort((a, b) => a.from - b.from)
      .map((m) => {
        const d = decided.get(m.from),
          c = check(m);
        return {
          from: m.from,
          to: m.to,
          ai: !m.missed ? words(m, c.at) : unlisted(noted(m)),
          decision: d?.decision,
          first: d?.first,
          example: d?.example,
          seen: d?.seen,
          open: !d && !m.missed,
          check: c,
        };
      });
  function sheet(): void {
    const cell = (name: string, cls: string, ...t: (Node | string | null)[]) =>
        h('td', { class: cls, 'data-name': name }, ...t),
      small = (t: string) => h('span', { class: 'quiet' }, t);

    const items = shown().sort((a, b) => a.from - b.from);
    rows.replaceChildren(
      ...judged().map((j, k) => {
        const m = items[k],
          c = j.check,
          t = time(m.from),
          says = SAYS[truthOf(c)];
        return h(
          'tr',
          { 'aria-current': now === m ? 'true' : null },
          h(
            'th',
            { scope: 'row' },
            jump(m.from, () => go(m)),
            small(long(m.to - m.from)),
            (t && small(t)) || null,
          ),
          h('td', { class: 'picture' }, trace(session.recording, m, c.at, j.open)),
          cell(MARKED[0], 'number', String(c.screen || 'none')),
          cell(MARKED[1], 'number', String(c.mother || 'none')),
          cell(
            MARKED[2],
            `number ${!j.open && c.baby ? 'blue' : 'quiet'}`,
            j.open ? '' : String(c.baby || 'none'),
          ),
          cell(
            'Electrode says',
            '',
            ...(j.open
              ? [small(c.read ? 'hidden until you decide' : 'no electrode here')]
              : says
                ? [says, small(`${truthOf(c) === 'right' ? c.right : c.wrong} of ${c.read} s`)]
                : [small(c.read ? 'too little to check' : 'no electrode')]),
          ),
          cell(
            'Hidden slow heart',
            '',
            ...(j.open || c.slow < LEAST ? [] : [`${brief(c.slow)}, about ${c.slowAt}`]),
          ),
          cell(
            'AI',
            '',
            ...(j.open
              ? []
              : [j.ai, (c.met >= LEAST && small(`like the mother ${c.near} of ${c.met} s`)) || null]),
          ),
          cell(
            'You decided',
            '',
            j.decision
              ? `${WORDS[j.decision]}${!j.first ? '' : j.first === j.decision ? ', changed and changed back' : `, at first ${WORDS[j.first]}`}`
              : '',
            (j.example && small('example')) || null,
            (j.decision && j.seen && small('answer seen before')) || null,
            (j.decision && fits(j.decision, c) === 'disagrees' && small('the electrode disagrees')) || null,
          ),
        );
      }),
    );
    // The whole truth first: what could not be checked is not "right", and what nobody looked at is not "fine".
    const done = list.filter((m) => decided.has(m.from)),
      over = gaps.filter((m) => decided.has(m.from)),
      kinds = done.map((m) => truthOf(check(m))),
      can = kinds.filter((t) => t !== 'none').length,
      count = (t: string) => kinds.filter((k) => k === t).length;
    const says = listed(
      [
        count('wrong') && `not the baby in ${count('wrong')}`,
        count('part') && `partly not the baby in ${count('part')}`,
        count('right') && `the baby in ${count('right')}`,
        count('mixed') && `not settled in ${count('mixed')}`,
      ].filter(Boolean) as string[],
    );
    const slow = [...done, ...(left().length ? over : gaps)]
      .map((m) => [m, check(m)] as const)
      .filter(([, c]) => c.slow >= LEAST);
    const heart = session.slow(slow.map(([m]) => m));
    danger.textContent = electrode
      ? hid(
          slow.map(([m, c]) => ({ from: m.from, long: c.slow })),
          heart.hidden,
        )
      : hers(done.filter((m) => decided.get(m.from)!.decision === 'mother'));
    danger.hidden = !danger.textContent;
    // While a moment is open, a total would tell how much still hides in it.
    const total = left().length ? null : heart;
    inAll.textContent = total ? slowInAll(total) : '';
    inAll.hidden = !inAll.textContent;
    rest.textContent = beyond(...session.beyond(list), list.length > 0);
    // What someone said before the electrode answered is their answer, also when they changed it later.
    const fit: Record<Fit, number> = { agrees: 0, disagrees: 0, open: 0 },
      judgedOnes = done.filter(canCheck);
    const known = done.filter((m) => decided.get(m.from)!.seen).length,
      // Agreeing with an answer that was on the screen before says nothing about the person's own judgement.
      blind = judgedOnes.filter((m) => !decided.get(m.from)!.seen);
    let own = 0,
      changed = false;
    for (const m of blind) {
      const k = decided.get(m.from)!;
      fit[fits(k.first ?? k.decision, check(m))]++;
      if (!k.example) own++;
      if (k.first && k.first !== k.decision) changed = true;
    }
    const filledIn = [...decided.values()].filter((k) => k.example).length,
      yours = decided.size - filledIn;
    note.hidden = !filledIn;
    if (filledIn) title.setAttribute('aria-describedby', 'example');
    else title.removeAttribute('aria-describedby');
    note.firstChild!.textContent = yours
      ? `${filledIn} of these ${decided.size} are example decisions. `
      : 'Example decisions. ';
    sum.textContent = `${!filledIn ? 'You decided' : yours ? 'You and the example decided' : 'The example decides'} ${done.length} of ${many(list.length, 'moment')} the AI listed${!gaps.length ? '' : left().length ? `. ${many(gaps.length, 'moment')} it left out ${gaps.length === 1 ? 'follows' : 'follow'} at the end` : gaps.length === 1 ? `, ${over.length ? 'and' : 'but not'} the one it left out` : `, and ${over.length} of the ${gaps.length} it left out`}.${!electrode ? ' The recording has no electrode signal, so nothing here was checked against the baby’s own heart.' : !done.length ? '' : can ? ` The electrode could check ${can === done.length ? (can === 1 ? 'it' : can === 2 ? 'both' : `all ${can}`) : can} of the listed ones: ${says}.`.replace('could check it of the listed ones', 'could check it') + ` ${agreed(fit, !own ? 'example' : own === blind.length ? 'yours' : 'both', changed)}` : ' The electrode could check none of the listed ones.'}${known ? ` ${seenBefore(known, list.length, judgedOnes.length - blind.length)}` : ''}`;
    const short = stray - kin.reduce((n, g) => n + check(g).wrong, 0),
      lacks = (['mother', 'monitor', 'numbers'] as const)
        .map((w) => [w, dark.filter((b) => missing(b) === w).length] as const)
        .filter(([, n]) => n);
    notes.replaceChildren(
      h(
        'p',
        {},
        `Times count from the start of the recording. “At the mark” means in the second marked in the picture. It stays the same, whichever second you looked at. “Like the mother” means within 10 beats of her pulse.${electrode ? ' “Not the baby” means that the screen was more than 20 beats away from the electrode in at least 80% of the seconds it could check, “partly” in at least 15 seconds or half of them. “Hidden slow heart” means that the electrode was under 110 while the screen showed 110 or more, and more than 20 beats away. The number is the middle value. When the electrode falls silent, its last number counts for up to three more seconds. An electrode can slip, miscount or pick up the mother’s heart too: where the blue line jumps, look twice.' : ''}`,
        known
          ? ' “Answer seen before” means that the first page or the finished record had already shown what the AI and the electrode say there.'
          : '',
        over.length
          ? ' At the moments the AI left out, the electrode’s number was on the screen while the question was asked.'
          : '',
      ),
      ...(electrode
        ? [
            h(
              'p',
              {},
              stray
                ? `Outside the listed moments the electrode shows the screen wrong for another ${long(stray)}.${gaps.length && left().length ? '' : gaps.length ? ` ${short > 0 ? `${long(stray - short)} of it stand in the table, the rest is in pieces of less than 15 seconds` : 'All of it stands in the table'}.` : ' No single piece reaches 15 seconds.'}`
                : 'Outside the listed moments the electrode shows no wrong number.',
            ),
            ...(total?.slow ? [h('p', {}, slowParts(total))] : []),
          ]
        : []),
      ...(dark.length
        ? [
            h(
              'p',
              {},
              `${Math.round(dark.reduce((n, b) => n + b.to - b.from, 0) / 60)} of the ${minutes} minutes can’t be judged from these numbers: ${listed(lacks.map(([w, n]) => `in ${many(n, 'box')} ${{ mother: 'the mother’s sensor gave no number for most of the time', monitor: 'the monitor showed none for most of the time', numbers: 'the numbers don’t settle it' }[w]}`))}. The notes of the birth may say more: ${dark.some((b) => missing(b) !== 'monitor') ? 'a pulse taken by hand' : ''}${lacks.length > 1 && dark.some((b) => missing(b) === 'monitor') ? ', or ' : ''}${dark.some((b) => missing(b) === 'monitor') ? 'how the baby was listened to while the monitor showed nothing' : ''}. ${kept.looked.size ? `You looked at ${[...kept.looked].filter((f) => dark.some((b) => b.from === f)).length} of ${many(dark.length, 'box')}. ` : ''}`,
              h(
                'button',
                {
                  type: 'button',
                  class: 'plain',
                  onclick: () => {
                    peek(0);
                    plot.root.scrollIntoView({ block: 'center' });
                  },
                },
                dark.length === 1 ? 'Look at the box' : `Go through the ${dark.length} boxes`,
              ),
            ),
          ]
        : []),
    );
  }

  /** The case stands on every printed page, so that a loose page can be matched. */
  const page = new CSSStyleSheet(),
    head = () =>
      page.replaceSync(
        `@page { margin: 16mm 12mm; @top-left { content: ${JSON.stringify([name, kept.caseNumber && `case ${kept.caseNumber}`, kept.reviewer && `reviewed by ${kept.reviewer}`].filter(Boolean).join(', '))}; font: 10pt sans-serif } @top-right { content: "Page " counter(page) " of " counter(pages); font: 10pt sans-serif } }`,
      );
  head();
  document.adoptedStyleSheets = [page];
  signal.addEventListener('abort', () => {
    document.adoptedStyleSheets = [];
  });
  const paper = () => ({
    recording: name,
    caseNumber: kept.caseNumber,
    reviewer: kept.reviewer,
    remarks: kept.remarks,
    clock: stamp,
  });
  const save = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF', toCsv(paper(), judged())], { type: 'text/csv' }));
    h('a', { href: url, download: `${name.replace(/\W+/g, '-').toLowerCase()}-review.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  /** On paper the remarks stand as plain text, because a box prints only the lines in view. */
  const written = h('p', { class: 'written' }, kept.remarks);
  const field = <K extends 'input' | 'textarea'>(
    tag: K,
    label: string,
    which: 'caseNumber' | 'reviewer' | 'began' | 'remarks',
    props: Record<string, unknown>,
  ) => {
    const e = h(tag, { ...props, autocomplete: 'off' }) as HTMLInputElement | HTMLTextAreaElement;
    e.value = kept[which];
    e.addEventListener('input', () => {
      kept[which] = e.value;
      keep(key, kept);
      head();
      box.classList.toggle('empty', !e.value);
      if (which === 'began') sheet();
      if (which === 'remarks') written.textContent = e.value;
    });
    const box = h('label', { class: tag === 'textarea' ? 'wide' : null }, label, e);
    box.classList.toggle('empty', !e.value);
    return box;
  };
  /** Takes the example away and leaves what the visitor decided. Then the first open moment asks its question. */
  function clearExample(): void {
    for (const [from, k] of [...decided]) if (k.example) decided.delete(from);
    keep(key, kept);
    // The address no longer asks for the example, so that a reload does not bring it back.
    history.replaceState(null, '', `#review?birth=${encodeURIComponent(id)}`);
    leftOut();
    go(opening(), undefined, false);
    plot.root.scrollIntoView({ block: 'center', behavior: 'instant' });
    focusOn();
  }
  record.append(
    title,
    note,
    danger,
    inAll,
    sum,
    rest,
    limit,
    h(
      'table',
      { class: electrode ? null : 'bare' },
      h('caption', { class: 'unseen' }, 'Moments and decisions'),
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          ...['Moment', 'Picture', ...MARKED, 'Electrode says', 'Hidden slow heart', 'AI', 'You decided'].map(
            (t, k) => h('th', { scope: 'col', class: k > 1 && k < 5 ? 'number' : null }, t),
          ),
        ),
      ),
      rows,
    ),
    notes,
    h(
      'div',
      { class: 'remark' },
      field('input', 'Case number', 'caseNumber', { type: 'text' }),
      field('input', 'Reviewed by', 'reviewer', { type: 'text' }),
      field('input', 'Recording began at', 'began', { type: 'datetime-local', step: 1 }),
      field('textarea', 'Remarks', 'remarks', { rows: 2 }),
      written,
    ),
    h(
      'div',
      { class: 'acts' },
      h('button', { type: 'button', class: 'outlined', onclick: () => print() }, 'Print'),
      h('button', { type: 'button', class: 'outlined', onclick: save }, 'Save as a table'),
    ),
    h(
      'p',
      { class: 'quiet keeps' },
      'The review stays in this tab until you close it. Print it or save the table to keep it.',
    ),
  );

  const more = unsure
    ? h(
        'label',
        { class: 'check' },
        h('input', { type: 'checkbox', checked: kept.more ?? deaf }),
        `${deaf ? `The mother’s sensor was silent for most of this recording. List ${many(unsure, 'moment')} where it` : `Also list ${many(unsure, 'moment')} where the mother’s sensor`} had given no number for over a minute. On the births used for design such flags were right one time in three, the others seven times in ten.`,
      )
    : null;
  more?.querySelector('input')!.addEventListener('change', (e) => {
    kept.more = (e.target as HTMLInputElement).checked;
    keep(key, kept);
    list = pick();
    leftOut();
    const t = now?.from;
    now = null;
    const same = [...list, ...gaps].find((m) => m.from === t);
    if (same) go(same);
    else look(plot.view.at);
    sheet();
  });
  const other = h(
    'select',
    { 'aria-label': 'Recording' },
    ...(own
      ? opened.map((o) => h('option', { value: o.id, selected: o.id === id }, o.name))
      : store.library.clips.map((c, k) =>
          h('option', { value: c.id, selected: c.id === id }, `Birth ${k + 1}`),
        )),
  );
  other.addEventListener('change', () => {
    location.hash = `#review?birth=${other.value}`;
  });

  root.replaceChildren(
    h(
      'div',
      { class: 'review' },
      h(
        'header',
        { class: 'part head' },
        h('h1', {}, h('label', {}, h('span', { class: 'unseen' }, name), other)),
        h('p', { class: 'length' }, `${minutes} min in boxes of five`),
        tally(blocks),
        electrode ? h('p', { class: 'electrode' }, h('i'), 'electrode on') : null,
        wider,
        h('a', { href: '#review', class: 'plain' }, own ? 'All your recordings' : 'All births'),
      ),
      h(
        'p',
        { class: 'intro' },
        `${list.length ? `My AI lists ${many(list.length, 'moment')} to check, and you decide. ${deaf && blocks.filter((b) => b.state === 'open').length * 2 > blocks.length ? 'The mother’s sensor was mostly silent, so most boxes say “can’t tell”. ' : ''}` : 'The AI lists the moments it doubts. '}${electrode ? `The electrode can check ${Math.round(on / 60)} of ${minutes} minutes.` : 'This recording has no electrode.'}${began == null ? '' : ` The second stage of labour, the last part, began at ${clock(Math.round(began))}.`}`,
      ),
      h('div', { class: 'strip' }, whole.root),
      plot.root,
      h('div', { class: 'dock' }, talk, acts, h('div', { class: 'walk' }, back, skip, play)),
      hints,
      more ? h('div', { class: 'part slim' }, more) : null,
      list.length || gaps.length || dark.length ? record : h('div', { class: 'part slim' }, rest),
      h(
        'section',
        { class: 'part' },
        h('h2', {}, 'What the marks mean'),
        meanings(blocks, held ?? undefined),
        h(
          'p',
          { class: 'quiet' },
          'In the row of the AI, a tall black mark means likely not the baby, a low grey one that it is unsure. The bracket is the time it waits before it answers. A dashed box in the chart is another moment that is still to decide. One black box can hold several moments. “Neither” is for noise, or for one heart counted twice or half. “It changed” is for a moment in which the screen went over from one heart to the other.',
        ),
        h(
          'p',
          { class: 'paper' },
          `Written with Whose Heartbeat? on ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. A research demo on recorded births, not for patient care.`,
        ),
      ),
    ),
  );
  /** Nobody should decide on a chart they can't see: while the record is being read, a key only leads back to it. */
  const inView = () => {
    const r = plot.root.getBoundingClientRect();
    return r.bottom > 160 && r.top < innerHeight - 160;
  };
  addEventListener(
    'keydown',
    (e) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        (e.target as HTMLElement).matches('select,textarea,input:not([type=range])')
      )
        return;
      // Whoever has gone on to a link or to a button of the record is not answering the question any more, and the first answer stays.
      // The heading of the record does not count: the page itself puts the focus there.
      const elsewhere = (e.target as HTMLElement).closest('.sheet :is(a, button, label), a:not(.acts a)');
      const does = {
        m: () => {
          void decide('mother');
        },
        b: () => {
          void decide('baby');
        },
        x: () => {
          void decide('neither');
        },
        c: () => {
          void decide('changed');
        },
        u: () => {
          void decide('unclear');
        },
        n: () => step(1),
        p: () => step(-1),
      }[e.key.toLowerCase()];
      if (does) {
        if (elsewhere) return;
        e.preventDefault();
        if (inView()) does();
        else plot.root.scrollIntoView({ block: 'center' });
      } else if (
        e.key === 'Enter' &&
        !talk.classList.contains('open') &&
        !(e.target as HTMLElement).matches('button,a,summary')
      )
        (acts.firstElementChild as HTMLElement | null)?.click();
    },
    { signal },
  );
  // Start where the electrode can answer, so that the first decision gets a reply.
  sheet();
  if (example && first && !(at > 0)) {
    go(first, undefined, false);
    record.scrollIntoView({ behavior: 'instant' });
    title.focus({ preventScroll: true });
    return;
  }
  if (at > 0 && !picked) look(at);
  else if (first) {
    go(first, undefined, false);
    clear(true);
  } else show(75, true);
}
