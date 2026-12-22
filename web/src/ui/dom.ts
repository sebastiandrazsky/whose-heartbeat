type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') e.className = String(v);
    else if (k === 'style')
      e.style.cssText = String(v); // set as an attribute, the page's own security policy would refuse it
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...children.filter((c): c is Node | string => !!c));
  return e;
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Calls `step` with progress 0 to 1. Resolves early when `signal` aborts. */
export function run(ms: number, step: (p: number) => void, signal: AbortSignal): Promise<void> {
  return new Promise((done) => {
    if (calm() || ms <= 0) {
      step(1);
      return done();
    }
    const t0 = performance.now();
    const tick = (t: number) => {
      if (signal.aborted) return done();
      const p = Math.min(1, Math.max(0, (t - t0) / ms));
      step(p);
      if (p < 1) requestAnimationFrame(tick);
      else done();
    };
    requestAnimationFrame(tick);
  });
}
