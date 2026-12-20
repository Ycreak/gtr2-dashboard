import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { startMusic } from "./music";
import { isChristmasSeason, readThemeEnabled, saveThemeEnabled } from "./season";
import { Snow } from "./Snow";
import { TreeDelivery } from "./TreeDelivery";
import "./christmas.css";

const MusicIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
    <path d="M6 2L14 0.5V11H12.4V4.6L7.6 5.5V13H6Z" />
    <ellipse cx="5" cy="13" rx="2.8" ry="2.1" />
    <ellipse cx="11.4" cy="11.2" rx="2.8" ry="2.1" />
  </svg>
);

const SnowflakeIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor">
    {[0, 60, 120].map((angle) => (
      <path
        key={angle}
        transform={`rotate(${angle} 8 8)`}
        strokeWidth="1.3"
        d="M8 1V15M6 2.5L8 4.5L10 2.5M6 13.5L8 11.5L10 13.5"
      />
    ))}
  </svg>
);

const ChristmasTheme = () => {
  const [enabled, setEnabled] = useState(readThemeEnabled);
  const [playing, setPlaying] = useState(false);
  const stopMusicRef = useRef<(() => void) | null>(null);

  // The decorations on the existing cards and tables are plain CSS, switched on
  // by this class on <html>.
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("christmas", enabled);
    return () => document.documentElement.classList.remove("christmas");
  }, [enabled]);

  const stopMusic = () => {
    stopMusicRef.current?.();
    stopMusicRef.current = null;
    setPlaying(false);
  };

  useEffect(() => () => stopMusicRef.current?.(), []);

  const toggleMusic = () => {
    if (playing) {
      stopMusic();
      return;
    }
    stopMusicRef.current = startMusic();
    setPlaying(true);
  };

  const toggleTheme = () => {
    if (enabled) stopMusic();
    saveThemeEnabled(!enabled);
    setEnabled(!enabled);
  };

  return (
    <>
      {enabled && (
        <>
          <div className="xmas-lights" aria-hidden="true" />
          <TreeDelivery />
          <Snow />
        </>
      )}
      <div className="xmas-controls">
        {enabled && (
          <button type="button" className={playing ? "active" : ""} onClick={toggleMusic}>
            <MusicIcon />
            <span>{playing ? "Stop music" : "Play music"}</span>
          </button>
        )}
        <button type="button" onClick={toggleTheme}>
          <SnowflakeIcon />
          <span>{enabled ? "Christmas off" : "Christmas on"}</span>
        </button>
      </div>
    </>
  );
};

export default function Christmas() {
  const [inSeason] = useState(() => isChristmasSeason(new Date()));
  return inSeason ? <ChristmasTheme /> : null;
}
