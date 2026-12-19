import type { CSSProperties } from "react";
import "./Kersjes.css";
import { isKersjes } from "./kersjesName";

// ==========================================
// KERSJES MODE
// Everything here exists so that one driver is impossible to miss.
// ==========================================
const KERSJES_TITLE = "Living Legend";

// Fixed positions (in % of the name box) so sparkles do not jump on re-render.
const SPARKLES = [
  { top: "-18%", left: "4%", delay: "0s", size: "0.9em" },
  { top: "60%", left: "18%", delay: "0.35s", size: "0.6em" },
  { top: "-25%", left: "38%", delay: "0.7s", size: "0.75em" },
  { top: "70%", left: "52%", delay: "0.15s", size: "0.9em" },
  { top: "-10%", left: "70%", delay: "0.55s", size: "0.6em" },
  { top: "55%", left: "88%", delay: "0.9s", size: "0.8em" },
  { top: "-22%", left: "98%", delay: "0.25s", size: "0.7em" },
];

/** Renders a driver name, unless it is Kersjes, in which case it renders a spectacle. */
export const DriverLabel = ({ name }: { name: string }) => {
  if (!isKersjes(name)) return <>{name}</>;

  return (
    <span className="kersjes">
      <span className="kersjes-crown" aria-hidden="true">♛</span>
      <span className="kersjes-stack">
        <span className="kersjes-name-wrap">
          <span className="kersjes-name">{name.toUpperCase()}</span>
          {SPARKLES.map((s, i) => (
            <span
              key={i}
              className="kersjes-sparkle"
              aria-hidden="true"
              style={{ top: s.top, left: s.left, animationDelay: s.delay, fontSize: s.size }}
            >
              ✦
            </span>
          ))}
        </span>
        <span className="kersjes-title">{KERSJES_TITLE}</span>
      </span>
    </span>
  );
};

// Pseudo-random but stable numbers, so effects do not jump on every re-render.
const rand = (i: number, n: number) =>
  (((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1;

const RAIN = Array.from({ length: 60 }, (_, i) => ({
  left: `${rand(i, 1) * 100}%`,
  delay: `${-rand(i, 2) * 6}s`,
  duration: `${3 + rand(i, 3) * 4}s`,
  size: `${6 + rand(i, 4) * 10}px`,
  shape: i % 3,
}));

const FIREWORK_COLORS = ["#ffd93b", "#ff4a3d", "#2a8be6", "#7cff2e", "#ffffff", "#ff7ae6"];

const BURSTS = Array.from({ length: 14 }, (_, i) => ({
  left: `${8 + rand(i, 5) * 84}%`,
  top: `${10 + rand(i, 6) * 50}%`,
  delay: `${(i * 0.4 + rand(i, 7) * 0.4).toFixed(2)}s`,
  color: FIREWORK_COLORS[i % FIREWORK_COLORS.length],
  size: 90 + rand(i, 8) * 90,
}));

const SPARKS_PER_BURST = 20;

const GLITTER = Array.from({ length: 90 }, (_, i) => ({
  left: `${rand(i, 9) * 100}%`,
  top: `${rand(i, 10) * 100}%`,
  delay: `${-rand(i, 11) * 2}s`,
  size: `${2 + Math.round(rand(i, 12) * 3)}px`,
}));

/**
 * Full-screen party: gold rain, pixel fireworks and glitter.
 * Only rendered while Kersjes leads the championship.
 */
export const KersjesCelebration = () => (
  <div className="kersjes-party" aria-hidden="true">
    {GLITTER.map((g, i) => (
      <span
        key={`g${i}`}
        className="glitter"
        style={{ left: g.left, top: g.top, width: g.size, height: g.size, animationDelay: g.delay }}
      />
    ))}

    {BURSTS.map((b, i) => (
      <div
        key={`b${i}`}
        className="firework"
        style={{ left: b.left, top: b.top, "--fw-color": b.color, "--fw-delay": b.delay, "--fw-size": `${b.size}px` } as CSSProperties}
      >
        {Array.from({ length: SPARKS_PER_BURST }, (_, s) => (
          <span
            key={s}
            className="spark"
            style={{ "--fw-angle": `${(360 / SPARKS_PER_BURST) * s}deg` } as CSSProperties}
          />
        ))}
      </div>
    ))}

    {RAIN.map((p, i) => (
      <span
        key={`r${i}`}
        className={`gold-piece shape-${p.shape}`}
        style={{
          left: p.left,
          animationDelay: p.delay,
          animationDuration: p.duration,
          width: p.size,
          height: p.size,
        }}
      />
    ))}
  </div>
);
