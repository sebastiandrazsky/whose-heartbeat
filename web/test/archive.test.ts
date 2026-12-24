import { expect, test } from 'vitest';
import { named, readFile } from '../src/ui/archive';

test('no two births get the same name, also after one was taken off the list', () => {
  expect([named('good', 'a'), named('good', 'b')]).toEqual(['good', 'good (2)']);
  // Pages and tables with the name “good” may already exist, so a third birth does not get it again.
  expect(named('good', 'c')).toBe('good (3)');
  expect(named('good (2)', 'd')).toBe('good (2) (2)');
  // The same birth opened again is still the same one.
  expect(named('good', 'a')).toBe('good');
});

test('a photo is no recording, whatever its size and name, and a broken recording still hears what is wrong with it', async () => {
  const why = (name: string, ...parts: BlobPart[]) =>
      readFile(new File(parts, name)).then(
        () => 'read',
        (e: Error) => e.message,
      ),
    none = 'This is not a recording. Choose a .fhrm or .csv file.',
    jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
    noise = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 197 + 13) % 256);
  // A small photo was called too short, a larger one was said to hold heart rates above 300.
  expect(await why('photo.jpg', jpeg)).toBe(none);
  expect(await why('photo.jpg', jpeg, noise(80_000))).toBe(none);
  expect(await why('photo.heic', noise(80_004))).toBe(none);
  expect(await why('photo.jpg', jpeg, new Uint8Array(13_000_000))).toBe(none);
  expect(await why('letter.docx', 'PK\x03\x04', noise(4_000))).toBe(none);
  // Also under the name of a recording.
  expect(await why('photo.fhrm', jpeg, noise(80_000))).toBe(none);
  expect(await why('photo.csv', jpeg, noise(80_000))).toBe(none);
  // What can be a recording gets the old answers.
  expect(await why('short.fhrm', new Uint8Array(4 + 8 * 4 * 30))).toContain('at least a minute');
  expect(await why('empty.fhrm')).toContain('too short');
  expect(await why('odd.fhrm', noise(80_004))).toContain('above 300');
  expect(await why('list.csv', 'a,b\n1,2\n')).toContain('the column names belt and mother');
  expect(await why('mine.csv', 'belt,mother\n', '140,80\n141,80\n'.repeat(4 * 40))).toBe('read');
});
