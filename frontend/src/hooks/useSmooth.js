import { useEffect, useRef, useState } from 'react';

const MS = 800;

// Glides the shown numbers to the new ones instead of jumping.
export function useSmooth(target) {
  const [shown, setShown] = useState(target);
  const latest = useRef(target);
  const key = target.join();

  useEffect(() => {
    const to = key.split(',').map(Number);
    const from = latest.current;
    const show = values => {
      latest.current = values;
      setShown(values);
    };
    if (
      from.length !== to.length ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      show(to);
      return undefined;
    }
    if (from.join() === key) return undefined;
    const start = performance.now();
    let frame;
    const tick = now => {
      const left = (1 - Math.min(Math.max((now - start) / MS, 0), 1)) ** 3;
      show(left ? to.map((v, i) => v + (from[i] - v) * left) : to);
      if (left) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key]);

  // The first render after the number of areas changes, before the effect runs.
  return shown.length === target.length ? shown : target;
}
