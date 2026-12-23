import { LEAST } from '../core/moments';
import type { Block } from '../core/record';
import { beltSeconds, fingerprint, parseFhrm, type Recording } from '../core/recording';
import { Session } from '../core/session';
import type { Store } from '../core/store';
import { parseTable, toTable } from '../core/table';
import { h } from './dom';
import { FINISHED } from './example';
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

/** Reads one chosen file. The error says what to do about it. */
async function readFile(f: File): Promise<Recording> {
  if (f.size > LIMIT)
    throw new Error(
      'This file is larger than 12 MB. A birth recording is usually under 1 MB, or 4 MB as a table.',
    );
  const r = /\.(csv|txt)$/i.test(f.name) ? parseTable(await f.text()) : parseFhrm(await f.arrayBuffer());
  if (r.seconds < 60) throw new Error('This recording is too short. It needs at least a minute.');
  beltSeconds(r);
  return r;
}

interface Entry {
  id: string;
  name: string;
  seconds: number;
  recording: () => Promise<Recording>;
  load: () => Promise<Session>;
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
    state = h('p', { class: 'state', role: 'status' }),
    problems = h('ul', { class: 'problems' });
  let sums: Block[] = [],
    total = 0,
    busy = false;
  const key = h('div', { class: 'key' });
  /** What has been read so far, in words and as the sum of all blocks. A recording that needed a second try counts as soon as it is there. */
  function tell(spent = 0): void {
    const length = Math.round(total / 60),
      much =
        length < 120
          ? `${length} ${length === 1 ? 'minute' : 'minutes'}`
          : `${Math.round(length / 60)} hours`;
    key.replaceChildren(...(sums.length ? [meanings(sums)] : []));
    state.textContent = total
      ? `${much} of recording read${spent ? ` in ${spent} ${spent === 1 ? 'second' : 'seconds'}` : ''}, on this computer.`
      : 'No recording has been read yet.';
  }
  let rows: { row: HTMLTableRowElement; look: number; sheet: Sheet }[] = [],
    longest = 1;
  const watch = new ResizeObserver(() => {
    hourMarks(scale, longest);
    for (const r of rows) r.sheet.draw();
  });
  watch.observe(axis);
  signal.addEventListener('abort', () => watch.disconnect());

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
        h('a', { href: `#review?birth=${encodeURIComponent(e.id)}` }, e.name),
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
    const mine = { row, look: -1, sheet },
      read = (): Promise<number> => {
        said.textContent = 'Reading';
        void e.recording().then(
          (r) => sheet.trace(r),
          () => {},
        );
        return e.load().then(
          (s) => {
            const blocks = s.record(),
              deaf = s.deaf(),
              listed = s.moments().filter((m) => m.sure || deaf),
              found = listed.length,
              can = listed.filter((m) => s.check(m).read >= LEAST).length,
              n = (state: string) => blocks.filter((b) => b.state === state).length;
            sheet.trace(s.recording);
            sheet.ink(blocks);
            said.replaceChildren(
              `${found} ${found === 1 ? 'moment' : 'moments'}${can === found || !s.recording.electrode.some((v) => v > 0) ? ' to decide' : `, ${can || 'none'} can be checked`}`,
              h(
                'span',
                { class: 'unseen' },
                `, ${Math.round(e.seconds / 60)} minutes: ${n('look')} blocks of five minutes to look at again, ${n('open')} it can’t tell`,
              ),
            );
            mine.look = n('look') / blocks.length;
            if (rows.includes(mine)) sums.push(...blocks);
            return e.seconds;
          },
          (error: Error) => {
            said.textContent = 'Not read';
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
                    });
                  },
                },
                'Try again',
              ),
            );
            bar.replaceChildren(again);
            return 0;
          },
        );
      };
    rows.push(mine);
    body.append(row);
    sheet.draw();
    return read();
  }
  /** Puts the recordings with the largest share of blocks to look at again first. Only on request, so that no row moves while someone aims at it. */
  const order = h(
    'select',
    { 'aria-label': 'Order' },
    h('option', { value: 'as' }, 'in their own order'),
    h('option', { value: 'most' }, 'most to look at first'),
  );
  const rank = () =>
    body.append(
      ...(order.value === 'most' ? [...rows].sort((a, b) => b.look - a.look) : rows).map((r) => r.row),
    );
  order.addEventListener('change', rank);

  let batch = 0;
  /** A newer list replaces an older one, even while the older one is still being read. */
  async function readAll(entries: Entry[], what: string): Promise<void> {
    const mine = ++batch,
      over = () => signal.aborted || mine !== batch;
    body.replaceChildren();
    rows = [];
    longest = Math.max(...entries.map((e) => e.seconds));
    order.value = 'as';
    hourMarks(scale, longest);
    const started = performance.now();
    let done = 0;
    total = 0;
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
    tell(Math.max(1, Math.round((performance.now() - started) / 1000)));
  }

  const mine = (o: Opened): Entry => ({
    drop: () => {
      opened.splice(opened.indexOf(o), 1);
      void show(true);
    },
    id: o.id,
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
    problems.replaceChildren();
    let good = 0;
    for (const f of files) {
      try {
        const id = `file-${++numbered}`,
          recording = await readFile(f),
          file = f.name.replace(/\.\w+$/, ''),
          key = `${file} ${recording.seconds} ${fingerprint(recording)}`;
        good++;
        if (opened.some((o) => o.key === key)) continue;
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
    if (!good || signal.aborted) return;
    waiting.hidden = true;
    await show(true);
  }
  /** The recordings of the visitor, or the public births. Both stay one click away from each other. */
  async function show(own: boolean): Promise<void> {
    list.own = own && opened.length > 0;
    table.classList.toggle('own', list.own);
    about.textContent = list.own
      ? `These are your recordings. They are read by a sixth network, which learned from all ${store.library.births} public recordings.`
      : `These are ${clips.length} recordings from the 50 births of the test: every one in which the electrode shows the monitor wrong for 20 seconds in a row, and right for 20 seconds in a row, not counting stretches that begin in the first two minutes or reach into the last 20 seconds of a recording. Each is read by a network that never met that birth.`;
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
    // The birth from the first page stands first, under its own number.
    else
      await readAll(
        clips
          .map((c, i) => ({
            id: c.id,
            name: `Birth ${i + 1}`,
            note: c.id === known ? 'the one from the first page' : '',
            seconds: c.seconds,
            recording: () => store.recording(c.id),
            load: async () =>
              new Session(
                await store.recording(c.id),
                store.delay,
                store.library.policy,
                await store.readings(c.id),
              ),
          }))
          .sort((a, b) => Number(b.id === known) - Number(a.id === known)),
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
  const sample = async () => {
    try {
      const url = URL.createObjectURL(
        new Blob([toTable(await store.recording(clips[0].id))], { type: 'text/csv' }),
      );
      h('a', { href: url, download: 'example-recording.csv' }).click();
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

  const lede = h(
    'p',
    { class: 'lede' },
    'Every mark is five minutes long. Striped means it can’t tell. After a difficult birth, midwives and doctors go back through hours like these. The AI reads them first, and you decide each moment.',
  );
  void howManyReal(store).then((n) => {
    if (n)
      lede.append(
        ` Not every doubt is real. On the ${n.every.births} births used for design, the screen was wrong for at least half of the time in ${n.every.real} of ${n.every.checked} such moments, but only in ${n.few.real} of ${n.few.checked} where ${n.share} of the numbers were wrong.`,
      );
  });

  root.replaceChildren(
    h(
      'div',
      { class: 'archive part' },
      h('header', {}, h('h1', {}, 'Where the line is black, the AI doubts whose heart it was.'), lede),
      h(
        'div',
        { class: 'tools' },
        input,
        h('label', { for: 'files', class: 'outlined' }, 'Open your recordings'),
        h('a', { class: 'plain', href: FINISHED }, 'See a finished record'),
        h(
          'button',
          {
            type: 'button',
            class: 'plain',
            onclick: () => {
              void sample();
            },
          },
          'Save an example table',
        ),
        h(
          'p',
          {},
          'Several at once, .fhrm or .csv. They stay on this computer. They have to hold the mother’s pulse as a continuous signal, from a finger clip or the belt. If you have no pulse, leave the column “mother” empty. The AI then mostly says “can’t tell”.',
        ),
      ),
      waiting,
      h('div', { role: 'alert' }, problems),
      h('div', { class: 'lists' }, state, h('label', { class: 'order' }, 'Recordings ', order), other),
      table,
      key,
      h(
        'div',
        { class: 'notes' },
        about,
        h(
          'details',
          {},
          h('summary', {}, 'Which files work'),
          h(
            'p',
            {},
            'A .fhrm file, the format of the public recordings from Lille. Or a .csv table with four rows for every second and the columns belt and mother, in beats a minute. The columns contractions and electrode are optional. Leave a cell empty when the monitor showed nothing. With a column seconds, the time of each row, the page also notices when rows are missing. Without it, it can’t. A belt number that repeats without any change for three seconds counts as held, not as new.',
          ),
          h(
            'p',
            {},
            `Your files are read by a sixth network, which learned from all ${store.library.births} public recordings. The test on the evidence page was done with the other five.`,
          ),
        ),
      ),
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
