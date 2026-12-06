import { useEffect, useMemo, useState } from 'react';

const FLAKES = ['*', 'o', '\u00b0']; // * o °
const COUNT = 24;
const CHARS = '01';

// Cheap CSS-only snow: fixed set of spans, randomized per mount.
// Hidden entirely via CSS when prefers-reduced-motion is set.
export default function Snow() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setEnabled(!mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const flakes = useMemo(
    () =>
      Array.from({ length: COUNT }, (_, i) => ({
        char: FLAKES[i % FLAKES.length],
        left: Math.random() * 100,
        dur: 6 + Math.random() * 9,
        delay: -Math.random() * 15,
        size: 0.6 + Math.random() * 0.7,
      })),
    []
  );

  if (!enabled) return null;
  return (
    <div className="snow" aria-hidden="true">
      {flakes.map((f, i) => (
        <span
          key={i}
          style={{
            left: `${f.left}%`,
            animationDuration: `${f.dur}s`,
            animationDelay: `${f.delay}s`,
            fontSize: `${f.size}rem`,
          }}
        >
          {f.char}
        </span>
      ))}
    </div>
  );
}
