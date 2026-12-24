import { dropHolds, HZ, type Recording } from './recording';

/**
 * A recording as a plain table, for monitors other than the one in the public data set.
 * One row for every quarter of a second. Columns: belt, mother, and if known contractions and electrode.
 * An optional column `seconds` is only used to check the spacing. Empty cells mean the monitor showed nothing.
 */
const NAMES = ['belt', 'mother', 'contractions', 'electrode'] as const;

export function parseTable(text: string): Recording {
  // A row of empty cells is a silent quarter of a second, not a blank line. Only the end of the file may be blank.
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  while (lines.length && !lines.at(-1)) lines.pop();
  while (lines.length && !lines[0].trim()) lines.shift();
  const head = lines[0] ?? '';
  const sep = [';', '\t', ','].find((c) => head.includes(c)) ?? ',',
    cells = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
  const names = cells(head).map((c) => c.toLowerCase()),
    column = (name: string) => names.indexOf(name);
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
  const at = column('seconds');
  if (at >= 0) {
    const first = value(rows[0][at], 2),
      last = value(rows[n - 1][at], n + 1),
      spacing = (last - first) / (n - 1);
    if (Math.abs(spacing * HZ - 1) > 0.02)
      throw new Error(
        `This table has ${spacing > 0 ? (1 / spacing).toFixed(1) : 'no'} rows for every second. It needs four, as the monitor sends them.`,
      );
    // In a long table a gap of minutes hides in that mean, and a silent sensor would look like a short pause.
    // So every minute is checked too. It may be 2.5 seconds off: times in whole seconds, on a clock that runs a little fast.
    const time = rows.slice(0, n).map((r, i) => (r[at] ? value(r[at], i + 2) : NaN)),
      jump = time.findIndex((t, i) => {
        const k = Math.max(0, i - HZ * 60);
        return Math.abs(t - time[k] - (i - k) / HZ) > 2.5;
      });
    if (jump >= 0)
      throw new Error(
        `Near line ${jump + 2} of this table the time jumps. It needs four rows for every second, also while the monitor showed nothing. Leave the cells of those rows empty.`,
      );
  }
  const [belt, mother, toco, electrode] = NAMES.map((name) => {
    const c = column(name),
      out = new Float32Array(n);
    if (c >= 0) for (let i = 0; i < n; i++) out[i] = value(rows[i][c], i + 2);
    return out;
  });
  if ([belt, mother, electrode].some((s) => s.some((v) => v > 300)))
    throw new Error('Heart rates above 300 found. Check that the columns hold beats a minute.');
  return { belt: dropHolds(belt), mother, toco, electrode: dropHolds(electrode), seconds: n / HZ };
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
