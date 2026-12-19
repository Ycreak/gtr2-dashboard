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

// Pseudo-random but stable layout for the gold rain.
const RAIN = Array.from({ length: 60 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return {
    left: `${r(1) * 100}%`,
    delay: `${-r(2) * 6}s`,
    duration: `${3 + r(3) * 4}s`,
    size: `${6 + r(4) * 10}px`,
    shape: i % 3,
  };
});

/** Gold confetti over the whole screen. Shown while Kersjes leads the championship. */
export const GoldRain = () => (
  <div className="gold-rain" aria-hidden="true">
    {RAIN.map((p, i) => (
      <span
        key={i}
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
