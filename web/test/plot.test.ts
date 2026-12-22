import { describe, expect, test } from 'vitest';
import {
  clock,
  linePath,
  overviewPath,
  pieces,
  stack,
  stretches,
  timeMarks,
  x,
  y,
  type Frame,
} from '../src/ui/plot';

const f: Frame = { from: 0, to: 100, low: 60, high: 160, width: 1000, height: 200 };
const series = (n: number, rate: (i: number) => number) =>
  Float32Array.from({ length: n * 4 }, (_, i) => rate(i));

describe('what is drawn', () => {
  test('a second and a rate land where the axis says', () => {
    expect(x(f, 50)).toBe(500);
    expect(y(f, 160)).toBe(0);
    expect(y(f, 60)).toBe(200);
  });
  test('a silence stays open, a missed beat does not', () => {
    const s = series(100, (i) => (i >= 80 && i < 100 ? 0 : i === 200 ? 0 : 120));
    expect(pieces(s, 0, 100)).toEqual([
      [0, 79],
      [100, 399],
    ]);
    expect(linePath(s, f).match(/M/g)).toHaveLength(2);
  });
  test('a single sample is still visible', () =>
    expect(
      linePath(
        series(100, (i) => (i === 40 ? 120 : 0)),
        f,
      ),
    ).toMatch(/^M100 80h/));
  test('an event of one second survives in the overview of hours', () => {
    const s = series(7200, (i) => (i >= 14_000 && i < 14_004 ? 200 : 120)),
      o = { ...f, to: 7200, high: 220, width: 300 };
    expect(overviewPath(s, o)).toContain(` ${Math.round(y(o, 200) * 10) / 10}L`);
  });
  test('stretches join over short breaks', () => {
    const on = new Set([3, 4, 5, 7, 20]);
    expect(stretches(0, 30, (s) => on.has(s), 1)).toEqual([
      [3, 8],
      [20, 21],
    ]);
  });
  test('time is written in one way', () => {
    expect(clock(7150)).toBe('1:59:10');
    expect(clock(545.9)).toBe('9:05');
    expect(timeMarks(f).length).toBeGreaterThan(5);
  });
  test('labels keep their order, never overlap, move together and stay inside', () => {
    expect(stack([100, 98, 101], [10, 10, 10], 0, 200)).toEqual(
      [79.67, 99.67, 119.67].map((v) => expect.closeTo(v, 1)),
    );
    expect(stack([20, 150], [10, 10], 0, 200)).toEqual([20, 150]);
    expect(stack([190, 195], [10, 10], 0, 200)).toEqual([170, 190]);
    expect(stack([1, 2], [10, 10], 0, 200)).toEqual([10, 30]);
  });
});
