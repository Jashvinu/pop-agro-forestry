import { useEffect, useRef, useState } from "react";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Counts a number up to `target`, easing out. Re-running with a new target
 * continues from the previously displayed value rather than snapping to 0,
 * so async data loads animate smoothly. Honours prefers-reduced-motion.
 */
export function useCountUp(target: number, duration = 900) {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0));
  const fromRef = useRef(0);

  useEffect(() => {
    if (prefersReducedMotion() || !Number.isFinite(target)) {
      setValue(target);
      fromRef.current = Number.isFinite(target) ? target : 0;
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setValue(from + (target - from) * easeOutCubic(t));
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
}

export function AnimatedNumber({
  value,
  format,
  duration,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
}) {
  const animated = useCountUp(value, duration);
  return (
    <>{format ? format(animated) : Math.round(animated).toLocaleString("en-US")}</>
  );
}
