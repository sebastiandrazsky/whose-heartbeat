import { dropHolds, HZ, type Recording } from './recording';

/**
 * A recording as a plain table, for monitors other than the one in the public data set.
 * One row for every quarter of a second. Columns: belt, mother, and if known contractions and electrode.
 * An optional column with the time of each row is only used to check the spacing. Empty cells mean the monitor showed nothing. After every name a unit may follow in brackets.
 */
const NAMES = ['belt', 'mother', 'contractions', 'electrode'] as const;
/** What the column with the time may be called, the clearest name first. */
const TIMES = ['seconds', 'sec', 'time', 't', 'timestamp'];
const bare = (name: string) => name.replace(/\s*[([].*[)\]]$/, '');

/** The seconds in a column of times. They may be written in seconds, in milliseconds or as a time of day. An empty cell gives NaN, and so does one that is no time. */
function clock(cells: string[], name: string): number[] {
  let turn = 0,
    last = -Infinity;
  const time = cells.map((c) => {
    const day = /(?:^|[T ])(\d{1,2}):(\d\d):(\d\d(?:[.,]\d+)?)/.exec(c);
    if (!day) return c ? Number(c.replace(',', '.')) : NaN;
    // At midnight, or at noon on a clock with twelve hours, the time starts again.
    let t = +day[1] * 3600 + +day[2] * 60 + Number(day[3].replace(',', '.')) + turn;
    for (; t < last - 40_000; t += 43_200) turn += 43_200;
    return (last = t);
  });
  if (cells.some((c) => c.includes(':'))) return time;
  // Nobody writes one row every 250 seconds. Without a unit, such a step is a quarter of a second in milliseconds.
  const thousandths = /[([]\s*(ms|msec|milliseconds?)\s*[)\]]$/.test(name) || Math.abs(pace(time) - 250) < 5;
  return thousandths ? time.map((t) => t / 1000) : time;
}
/** The mean step from one row to the next, or NaN where fewer than two rows have a time. */
function pace(time: number[]): number {
  const first = time.findIndex((t) => !Number.isNaN(t)),
    last = time.length - 1 - [...time].reverse().findIndex((t) => !Number.isNaN(t));
  return (time[last] - time[first]) / (last - first);
}
/** The step of a column that rises by the same amount from row to row, as a time or a counter does. Otherwise 0. */
function rise(time: number[]): number {
  const steps = time.slice(1).map((t, i) => t - time[i]),
    step = steps.filter((s) => !Number.isNaN(s)).sort((a, b) => a - b)[Math.floor(steps.length / 2)];
  // One row in twenty may be missing or have no number.
  return step > 0 && steps.filter((s) => Math.abs(s - step) <= step / 10).length >= steps.length * 0.95
    ? step
    : 0;
}

export function parseTable(text: string): Recording {
  // A row of empty cells is a silent quarter of a second, not a blank line. Only the end of the file may be blank.
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  while (lines.length && !lines.at(-1)) lines.pop();
  while (lines.length && !lines[0].trim()) lines.shift();
  const head = lines[0] ?? '';
  const sep = [';', '\t', ','].find((c) => head.includes(c)) ?? ',',
    cells = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
  const names = cells(head).map((c) => c.toLowerCase()),
    column = (name: string) => names.findIndex((c) => bare(c) === name);
  if (column('belt') < 0 || column('mother') < 0)
    throw new Error('This table needs a first line with the column names belt and mother.');
  // With a semicolon or a tab between the cells, a comma may be the decimal sign.
  const value = (cell: string | undefined, line: number) => {
    if (!cell) return 0;
    const v = Number(sep === ',' ? cell : cell.replace(',', '.'));
    if (!Number.isFinite(v) || v < 0 || v > 100_000)
      throw new Error(`Line ${line} of this table has “${cell.slice(0, 20)}” where a number should be.`);
    return v;
  };
  const rows = lines.slice(1).map(cells),
    n = Math.floor(rows.length / HZ) * HZ;
  if (n < HZ * 60)
    throw new Error('This table is too short. It needs at least a minute, with four rows for every second.');
  // A decimal comma cuts a number in two here, and the decimals would pass for the next column: the mother's pulse.
  const long = sep === ',' ? rows.findIndex((r) => r.length > names.length) : -1;
  if (long >= 0)
    throw new Error(
      `Line ${long + 2} of this table has more cells than the first line. Write decimals with a point, or put a semicolon between the cells.`,
    );
  const named = TIMES.map((t) => names.findIndex((c) => bare(c) === t)).find((c) => c >= 0) ?? -1,
    times = (c: number) =>
      clock(
        rows.slice(0, n).map((r) => r[c] ?? ''),
        names[c],
      );
  let doubt: string | undefined;
  if (named >= 0) {
    const time = times(named),
      odd = time.findIndex((t, i) => Number.isNaN(t) && rows[i][named]);
    if (odd >= 0)
      throw new Error(
        `Line ${odd + 2} of this table has “${rows[odd][named].slice(0, 20)}” where a time in seconds should be.`,
      );
    const spacing = pace(time);
    if (Math.abs(spacing * HZ - 1) > 0.02)
      throw new Error(
        `This table has ${spacing > 0 ? (1 / spacing).toFixed(1) : 'no'} rows for every second. It needs four, as the monitor sends them.`,
      );
    // In a long table a gap of minutes hides in that mean, and a silent sensor would look like a short pause.
    // So every minute is checked too. It may be 2.5 seconds off: times in whole seconds, on a clock that runs a little fast.
    const jump = time.findIndex((t, i) => {
      const k = Math.max(0, i - HZ * 60);
      return Math.abs(t - time[k] - (i - k) / HZ) > 2.5;
    });
    if (jump >= 0)
      throw new Error(
        `Near line ${jump + 2} of this table the time jumps. It needs four rows for every second, also while the monitor showed nothing. Leave the cells of those rows empty.`,
      );
  } else {
    // A time under another name, or only a counter: that is for the person to say.
    let fits = false;
    for (const [c, name] of names.entries()) {
      if (NAMES.some((known) => known === bare(name))) continue;
      const time = times(c),
        step = rise(time);
      // Four rows for every second, also where the time is written in whole seconds.
      if (Math.abs((step || pace(time)) * HZ - 1) <= 0.02) {
        fits = true;
        continue;
      }
      if (!step) continue;
      const minutes = Math.round(n / HZ / 60);
      doubt = `Check that this recording is ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} long, because ${name ? `the column “${name.slice(0, 20)}”` : 'a column without a name'} rises by ${Number(step.toPrecision(2))} in every row, and four rows were read as one second.`;
      break;
    }
    const minutes = Math.round(n / HZ / 60);
    if (!fits)
      doubt ??= `Check that this recording is ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} long. The table has no times, so four rows were read as one second.`;
  }
  const [belt, mother, toco, electrode] = NAMES.map((name) => {
    const c = column(name),
      out = new Float32Array(n);
    if (c >= 0) for (let i = 0; i < n; i++) out[i] = value(rows[i][c], i + 2);
    return out;
  });
  if ([belt, mother, electrode].some((s) => s.some((v) => v > 300)))
    throw new Error('Heart rates above 300 found. Check that the columns hold beats a minute.');
  return { belt: dropHolds(belt), mother, toco, electrode: dropHolds(electrode), seconds: n / HZ, doubt };
}

/** Twenty minutes of a recording as such a table, to show what the program expects. */
export function toTable(r: Recording, from = 0, seconds = 1200): string {
  const start = from * HZ,
    n = Math.min(r.seconds - from, seconds) * HZ,
    cell = (s: Float32Array, i: number) =>
      s[start + i] > 0 ? String(Math.round(s[start + i] * 100) / 100) : '';
  const out = ['seconds,belt,mother,contractions,electrode'];
  for (let i = 0; i < n; i++)
    out.push([i / HZ, cell(r.belt, i), cell(r.mother, i), cell(r.toco, i), cell(r.electrode, i)].join(','));
  return `${out.join('\n')}\n`;
}
