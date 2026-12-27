import { LEAST } from '../core/moments';
import type { Block } from '../core/record';
import { beltSeconds, fingerprint, parseFhrm, type Recording } from '../core/recording';
import { Session } from '../core/session';
import type { Store } from '../core/store';
import { parseTable, toTable } from '../core/table';
import { calm, h } from './dom';
import { FINISHED, OFFERED, SAMPLE, UNSEEN } from './example';
import { hourMarks, meanings, Sheet } from './record';
import { howManyReal } from './sum';

/** A recording the visitor opened. It lives only in this tab. `key` names its review: the file, its length and its content. */
export interface Opened {
  id: string;
  name: string;
  key: string;
  recording: Recording;
  session?: Session;
}
export const opened: Opened[] = [];
const names = new Map<string, string>();
/** The name of a birth: “good”, then “good (2)”. Until the page is loaded again no other birth gets it, also not after this one was taken off the list, because pages and tables may already carry it. */
export function named(file: string, key: string): string {
  let name = names.get(key) ?? file;
  if (!names.has(key)) for (let k = 2; [...names.values()].includes(name); k++) name = `${file} (${k})`;
  names.set(key, name);
  return name;
}
let numbered = 0;
/** Which list the page shows, and the file whose review waits after a reload. */
export const list = { own: false, waiting: '' };
const LIMIT = 12_000_000;

/** Reads one chosen file. The error says what to do about it. A photo or a letter is no recording that went wrong, so nobody is told about its length or its heart rates. */
export async function readFile(f: File): Promise<Recording> {
  const none = new Error('This is not a recording. Choose a .fhrm or .csv file.'),
    kind = /\.(fhrm|csv|txt)$/i.exec(f.name)?.[1]?.toLowerCase();
  if (f.size > LIMIT)
    throw kind
      ? new Error(
          'This file is larger than 12 MB. A birth recording is usually under 1 MB, or 4 MB as a table.',
        )
      : none;
  if (kind && kind !== 'fhrm') {
    const text = await f.text();
    // No table has a zero byte or many signs that are not text.
    if (text.includes('\0') || (text.match(/\uFFFD/g)?.length ?? 0) * 50 > text.length) throw none;
    return whole(parseTable(text));
  }
  const bytes = await f.arrayBuffer();
  if (picture(bytes)) throw none;
  try {
    return whole(parseFhrm(bytes));
  } catch (e) {
    // Without the ending .fhrm the file may still be a recording. If it can't be read as one, it is something else.
    throw kind ? e : none;
  }
}
/** Photos, PDFs and packed files, also under another name: their first bytes say so. */
function picture(bytes: ArrayBuffer): boolean {
  const start = String.fromCharCode(...new Uint8Array(bytes.slice(0, 12)));
  return /^(\xFF\xD8\xFF|\x89PNG|GIF8|%PDF|PK\x03\x04|RIFF|.{4}ftyp)/s.test(start);
}
/** Long enough, and with heart rates in it. */
function whole(r: Recording): Recording {
  if (r.seconds < 60) throw new Error('This recording is too short. It needs at least a minute.');
  beltSeconds(r);
  return r;
}

interface Entry {
  id: string;
  name: string;
  /** Under which the store keeps the time of its reading. */ timed: string | Recording;
  seconds: number;
  recording: () => Promise<Recording>;
  load: () => Promise<Session>;
  /** Where it opens, if not at its first moment. */ href?: string;
  note?: string;
  /** Takes an own recording off the list. */ drop?: () => void;
}

export function archiveView(root: HTMLElement, store: Store, signal: AbortSignal): void {
  const { clips, cases } = store.library,
    known = cases[0].clip,
    hours = Math.round(clips.reduce((n, c) => n + c.seconds, 0) / 3600);
  const body = h('tbody'),
    scale = h('div', { class: 'hours', 'aria-hidden': 'true' }),
    axis = h(
      'th',
      { scope: 'col', class: 'where' },
      h('span', { class: 'unseen' }, 'Every five minutes'),
      scale,
    ),
    state = h('p', { class: 'state', role: 'status', tabindex: -1 }),
    problems = h('ul', { class: 'problems', tabindex: -1 });
  let sums: Block[] = [],
    total = 0,
    /** Moments on the lists, and the seconds a person looks at. */ found = 0,
    ahead = 0,
    busy = false;
  const key = h('div', { class: 'key' });
  /** What has been read so far, in words and as the sum of all boxes. A recording that needed a second try counts as soon as it is there. */
  function tell(spent = 0): void {
    const length = Math.round(total / 60),
      much =
        length < 120
          ? `${length} ${length === 1 ? 'minute' : 'minutes'}`
          : `${Math.round(length / 60)} hours`;
    key.replaceChildren(...(sums.length ? [meanings(sums)] : []));
    state.textContent = total
      ? `${much} of recording read${spent ? ` in ${spent} ${spent === 1 ? 'second' : 'seconds'}` : ''}, on this device.${ahead >= 60 ? ` My AI lists ${found} ${found === 1 ? 'moment' : 'moments'}, ${Math.round(ahead / 60)} minutes in total.` : ''}`
      : 'No recording has been read yet.';
  }
  let rows: {
      id: string;
      row: HTMLTableRowElement;
      look: number;
      sheet: Sheet;
      /** Only while it is not read. */ complain?: () => void;
    }[] = [],
    longest = 1;
  const watch = new ResizeObserver(() => {
    hourMarks(scale, longest);
    for (const r of rows) r.sheet.draw();
  });
  watch.observe(axis);
  signal.addEventListener('abort', () => watch.disconnect());

  /** The solid button: the birth to start with, or the visitor's own file. When that one could not be read it leads nowhere. */
  const start = h('a', { class: 'solid' });
  let latest = '';
  function lead(): void {
    const own = list.own ? (opened.find((o) => o.id === latest) ?? opened.at(-1)) : undefined;
    start.textContent = own
      ? `Go through ${own.name.length > 18 ? `${own.name.slice(0, 9)}…${own.name.slice(-6)}` : own.name}`
      : `Start with Birth ${clips.findIndex((c) => c.id === UNSEEN.birth) + 1}`;
    if (rows.find((r) => r.id === (own?.id ?? UNSEEN.birth))?.complain) {
      start.removeAttribute('href');
      start.setAttribute('role', 'link');
      start.setAttribute('aria-disabled', 'true');
      return;
    }
    start.setAttribute('href', own ? `#review?birth=${encodeURIComponent(own.id)}` : OFFERED);
    start.removeAttribute('role');
    start.removeAttribute('aria-disabled');
  }
  /** Said once for all that are missing. */
  function missing(n: number): void {
    state.replaceChildren(
      `${n < rows.length ? `${n} of the ${rows.length} recordings could not` : n === 1 ? 'The recording could not' : 'None of the recordings could'} be read. ${reason.replace(/^Could not load the recording\. | and try again(?=\.$)/g, '')} `,
      h(
        'button',
        {
          type: 'button',
          class: 'plain',
          onclick: () => {
            state.focus();
            void show(list.own);
          },
        },
        'Try again',
      ),
    );
  }

  /** One birth on the sheet. Its line is there as soon as the file is, and turns black where the AI doubts it when the AI has read it. A recording that did not load can be tried again. Gives the seconds read. */
  function line(e: Entry): Promise<number> {
    const said = h('span', { class: 'quiet' }, 'Reading'),
      sheet = new Sheet(e.seconds, longest, (second) => {
        location.hash = `#review?birth=${encodeURIComponent(e.id)}&at=${second}`;
      }),
      bar = h('td', { class: 'where' }, sheet.root);
    const row = h(
      'tr',
      {},
      h(
        'th',
        { scope: 'row' },
        h('a', { href: e.href ?? `#review?birth=${encodeURIComponent(e.id)}` }, e.name),
        e.note ? h('span', { class: 'quiet' }, e.note) : null,
        said,
        e.drop &&
          h(
            'button',
            {
              type: 'button',
              class: 'plain drop',
              'aria-label': `Remove ${e.name} from the list`,
              onclick: e.drop,
            },
            'Remove',
          ),
      ),
      bar,
    );
    const mine: (typeof rows)[number] = { id: e.id, row, look: -1, sheet },
      read = (): Promise<number> => {
        said.textContent = 'Reading';
        mine.complain = undefined;
        void e.recording().then(
          (r) => sheet.trace(r),
          () => {},
        );
        return e.load().then(
          (s) => {
            const blocks = s.record(),
              deaf = s.deaf(),
              listed = s.moments().filter((m) => m.sure || deaf),
              can = listed.filter((m) => s.check(m).read >= LEAST).length,
              n = (state: string) => blocks.filter((b) => b.state === state).length;
            sheet.trace(s.recording);
            sheet.ink(blocks);
            said.replaceChildren(
              `${listed.length} ${listed.length === 1 ? 'moment' : 'moments'}${!s.recording.electrode.some((v) => v > 0) ? ' to decide' : can === listed.length && can > 1 ? ', all can be checked' : `, ${can || 'none'} can be checked`}`,
              h(
                'span',
                { class: 'unseen' },
                `, ${Math.round(e.seconds / 60)} minutes: ${n('look')} boxes of five minutes to look at again, ${n('open')} it can’t tell`,
              ),
            );
            mine.look = n('look') / blocks.length;
            if (rows.includes(mine)) {
              sums.push(...blocks);
              found += listed.length;
              ahead += listed.reduce((n, m) => n + m.to - m.from, 0);
            }
            return e.seconds;
          },
          (error: Error) => {
            said.textContent = 'Not read';
            reason = error.message;
            const again = h(
              'p',
              { class: 'quiet' },
              `${error.message} `,
              h(
                'button',
                {
                  type: 'button',
                  class: 'plain',
                  onclick: () => {
                    again.replaceWith(sheet.root);
                    void read().then((n) => {
                      if (n && rows.includes(mine)) {
                        total += n;
                        if (!busy) tell();
                      }
                      if (!n) mine.complain?.();
                      lead();
                    });
                  },
                },
                'Try again',
              ),
            );
            mine.complain = () => bar.replaceChildren(again);
            return 0;
          },
        );
      };
    rows.push(mine);
    body.append(row);
    sheet.draw();
    return read();
  }
  /** Puts the recordings with the largest share of boxes to look at again first. Only on request, so that no row moves while someone aims at it. */
  const order = h(
    'select',
    { 'aria-label': 'Order' },
    h('option', { value: 'as' }, 'by number'),
    h('option', { value: 'most' }, 'most to look at first'),
  );
  const rank = () =>
    body.append(
      ...(order.value === 'most' ? [...rows].sort((a, b) => b.look - a.look) : rows).map((r) => r.row),
    );
  order.addEventListener('change', rank);

  let batch = 0,
    reason = '';
  /** A newer list replaces an older one, even while the older one is still being read. */
  async function readAll(entries: Entry[], what: string): Promise<void> {
    const mine = ++batch,
      over = () => signal.aborted || mine !== batch;
    body.replaceChildren();
    rows = [];
    longest = Math.max(...entries.map((e) => e.seconds));
    order.value = 'as';
    order.options[0].text = list.own ? 'as you opened them' : 'by number';
    hourMarks(scale, longest);
    let done = 0;
    total = 0;
    found = 0;
    ahead = 0;
    busy = true;
    sums = [];
    key.replaceChildren();
    state.textContent = `Reading ${what}. 0 of ${entries.length} done.`;
    await Promise.all(
      entries.map((e) =>
        line(e).then((n) => {
          if (!over()) total += n;
          done++;
          if (!over()) state.textContent = `Reading ${what}. ${done} of ${entries.length} done.`;
        }),
      ),
    );
    if (over()) return;
    busy = false;
    lead();
    tell(Math.max(1, Math.round(store.spent(entries.map((e) => e.timed)))));
    const unread = rows.filter((r) => r.complain);
    if (unread.length > 1 || unread.length === rows.length) missing(unread.length);
    else unread[0]?.complain?.();
  }

  const mine = (o: Opened): Entry => ({
    drop: () => {
      opened.splice(opened.indexOf(o), 1);
      void show(true);
    },
    id: o.id,
    timed: o.recording,
    recording: () => Promise.resolve(o.recording),
    name: o.name,
    seconds: o.recording.seconds,
    load: async () =>
      (o.session ??= new Session(
        o.recording,
        store.delay,
        store.library.policy,
        await store.read(o.recording),
      )),
  });
  const input = h('input', {
    type: 'file',
    id: 'files',
    class: 'unseen',
    accept: '.fhrm,.csv,.txt',
    multiple: true,
  });
  /** Every file gets a number of its own before it is read, so two quick drops can never share one. */
  async function take(files: File[]): Promise<void> {
    if (!files.length) return;
    problems.replaceChildren();
    let good = '';
    for (const f of files) {
      try {
        const id = `file-${++numbered}`,
          recording = await readFile(f),
          file = f.name.replace(/\.\w+$/, ''),
          key = `${file} ${recording.seconds} ${fingerprint(recording)}`;
        if (recording.doubt) problems.append(h('li', {}, h('strong', {}, f.name), `: ${recording.doubt}`));
        good = opened.find((o) => o.key === key)?.id ?? id;
        if (good !== id) continue;
        opened.push({ id, key, recording, name: named(file, key) });
        try {
          sessionStorage.setItem(`name ${id}`, file);
        } catch {
          /* only the hint after a reload is lost */
        }
      } catch (e) {
        problems.append(
          h(
            'li',
            {},
            h('strong', {}, f.name),
            `: ${e instanceof Error ? e.message : 'This file could not be read.'}`,
          ),
        );
      }
    }
    if (signal.aborted) return;
    const failed = problems.childElementCount > 0;
    open(failed);
    if (!good) return bring(problems);
    latest = good;
    waiting.hidden = true;
    const reading = show(true);
    bring(failed ? problems : lists, failed ? problems : body.querySelector(`a[href$="=${good}"]`));
    await reading;
  }
  /** Moves the page and the keyboard to what has just happened. On a phone it would otherwise happen below the edge. */
  function bring(e: HTMLElement, to: HTMLElement | null = e): void {
    const { top, bottom } = e.getBoundingClientRect();
    // Around an error the button for another file stays in sight. Under the head of the list comes the recording.
    if (top < 0 || bottom > innerHeight * 0.75)
      e.scrollIntoView({
        block: e === problems ? 'center' : 'start',
        behavior: calm() ? 'auto' : 'smooth',
      });
    to?.focus({ preventScroll: true });
  }
  /** The recordings of the visitor, or the public births. Both stay one click away from each other. */
  async function show(own: boolean): Promise<void> {
    list.own = own && opened.length > 0;
    lead();
    table.classList.toggle('own', list.own);
    about.replaceChildren(
      ...(list.own
        ? [
            `These are your recordings. They are read by a sixth network, which learned from all ${store.library.births} public recordings.`,
          ]
        : [
            `These are ${clips.length} of the 50 test births, chosen by a fixed rule and not by hand: in each, the electrode shows the monitor wrong for 20 seconds in a row and right for 20 seconds in a row, not counting the first two minutes. `,
            h(
              'a',
              {
                href: 'https://github.com/sebastiandrazsky/whose-heartbeat/blob/main/docs/METHOD.md#scope',
                rel: 'noreferrer',
              },
              'One birth is missing because of these two minutes',
            ),
            '. Each is read by a network that had not learned from that recording.',
          ]),
    );
    other.hidden = !opened.length;
    other.textContent = list.own
      ? `Show the ${clips.length} public births`
      : opened.length === 1
        ? 'Show your recording'
        : `Show your ${opened.length} recordings`;
    if (list.own)
      await readAll(
        opened.map(mine),
        opened.length === 1 ? 'your recording' : `your ${opened.length} recordings`,
      );
    else
      await readAll(
        clips.map((c, i) => ({
          id: c.id,
          timed: c.id,
          name: `Birth ${i + 1}`,
          note:
            c.id === known
              ? 'the one from the first page'
              : c.id === UNSEEN.birth
                ? 'picked by hand to start with'
                : '',
          ...(c.id === UNSEEN.birth ? { href: OFFERED } : {}),
          seconds: c.seconds,
          recording: () => store.recording(c.id),
          load: async () =>
            new Session(
              await store.recording(c.id),
              store.delay,
              store.library.policy,
              await store.readings(c.id),
            ),
        })),
        `${clips.length} births, ${hours} hours`,
      );
  }
  const about = h('p'),
    other = h('button', {
      type: 'button',
      class: 'plain',
      onclick: () => {
        void show(!list.own);
      },
    }),
    waiting = h(
      'p',
      { class: 'waiting', hidden: !list.waiting },
      `To go on with the review of “${list.waiting}”, open the file again. Your decisions are kept in this tab.`,
    );
  list.waiting = '';
  input.addEventListener('change', () => {
    void take([...(input.files ?? [])]);
    input.value = '';
  });
  /** The example as a file to keep, or opened here like a file of the visitor's own. */
  const sample = async (keep: boolean) => {
    try {
      const file = new File([toTable(await store.recording(SAMPLE), 300)], 'example-recording.csv', {
        type: 'text/csv',
      });
      if (!keep) return void (await take([file]));
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      problems.replaceChildren(
        h('li', {}, e instanceof Error ? e.message : 'The example could not be loaded.'),
      );
    }
  };
  const table = h(
    'table',
    { class: 'births' },
    h('caption', { class: 'unseen' }, 'Recordings, and what the AI found in each'),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'unseen' }, 'Recording')), axis)),
    body,
  );

  /** What a doubt is worth, below the list where the births are chosen. */
  const real = h(
    'p',
    { class: 'real' },
    'My AI reads the recording first and says where to look. You decide each moment.',
  );
  void howManyReal(store).then((n) => {
    if (n)
      real.append(
        ` On the ${n.every.births} test births, the electrode confirmed ${n.every.real} of the ${n.every.checked} listed moments it could check. In the births where ${n.share} of the numbers were wrong, it was ${n.few.real} of ${n.few.checked}.`,
      );
  });
  /** The rules for own files stand where files are chosen. Nobody else has to read past them. */
  const own = h(
      'div',
      { class: 'own-files', id: 'own' },
      h(
        'p',
        {},
        'Choose one or several files, .fhrm or .csv. They stay on this device. They have to hold the mother’s pulse as a continuous signal, from a finger clip or the belt. If you have no pulse, leave the column “mother” empty. The AI then mostly says “can’t tell”. The example table holds 20 minutes of Birth 10, with the electrode. The AI for your own files has learned from that birth, so it is no test.',
      ),
      h(
        'div',
        { class: 'tools' },
        input,
        h('label', { for: 'files', class: 'outlined' }, 'Choose files'),
        h(
          'button',
          {
            type: 'button',
            class: 'plain',
            onclick: () => {
              void sample(false);
            },
          },
          'Try it with an example',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'plain',
            onclick: () => {
              void sample(true);
            },
          },
          'Save the example as a table',
        ),
      ),
      h(
        'details',
        {},
        h('summary', {}, 'Which files work'),
        h(
          'p',
          {},
          'A .fhrm file, the format of the public recordings from Lille. Or a .csv table with four rows for every second and the columns belt and mother, in beats a minute. The columns contractions and electrode are optional. Leave a cell empty when the monitor showed nothing. With a column seconds or time, the time of each row, the page also finds out when rows are missing. Without it, it can’t. A belt number that repeats without any change for three seconds counts as held, not as new.',
        ),
        h(
          'p',
          {},
          `Your files are read by a sixth network, which learned from all ${store.library.births} public recordings. The test on the evidence page was done with the other five.`,
        ),
      ),
    ),
    opener = h(
      'button',
      { type: 'button', class: 'plain', 'aria-controls': 'own', onclick: () => open(!!own.hidden) },
      'Open your own file',
    ),
    lists = h('div', { class: 'lists' }, state, h('label', { class: 'order' }, 'Recordings ', order), other);
  function open(yes: boolean): void {
    own.hidden = !yes;
    opener.setAttribute('aria-expanded', String(yes));
  }
  open(!waiting.hidden);

  root.replaceChildren(
    h(
      'div',
      { class: 'archive part' },
      h(
        'header',
        {},
        h('h1', {}, 'My AI read these births. Black is where to look again.'),
        h(
          'p',
          { class: 'lede' },
          'They were recorded during labour. After a difficult birth, midwives and doctors go back through hours like these to learn what happened. A black box is five minutes with something to look at. In a striped one my AI can’t tell.',
        ),
      ),
      h(
        'div',
        { class: 'tools' },
        start,
        h('a', { class: 'plain', href: FINISHED }, 'See a finished record'),
        opener,
      ),
      own,
      waiting,
      h('div', { role: 'alert' }, problems),
      lists,
      table,
      key,
      real,
      h('div', { class: 'notes' }, about),
    ),
  );
  const drop = (e: DragEvent) => {
    e.preventDefault();
    if (e.type === 'drop') void take([...(e.dataTransfer?.files ?? [])]);
  };
  root.addEventListener('dragover', drop, { signal });
  root.addEventListener('drop', drop, { signal });

  void show(list.own);
}
