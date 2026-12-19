import { useEffect, useRef, useState } from "react";
import { ChiptunePlayer } from "./music";
import "./MusicToggle.css";

const STORAGE_KEY = "gtr2-music";

const loadPreference = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
};

const savePreference = (on: boolean) => {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Storage can be unavailable (private mode); the toggle still works.
  }
};

/** Pixel speaker button. Plays the fanfare instead of the race theme while `fanfare` is true. */
export const MusicToggle = ({ fanfare }: { fanfare: boolean }) => {
  const player = useRef<ChiptunePlayer | null>(null);
  const [on, setOn] = useState(false);

  const getPlayer = () => (player.current ??= new ChiptunePlayer());

  useEffect(() => {
    getPlayer().setFanfare(fanfare);
  }, [fanfare]);

  // Browsers only allow sound after a click or tap. If music was on last time,
  // start it again on the first interaction anywhere on the page.
  useEffect(() => {
    if (!loadPreference()) return;
    const resume = () => {
      getPlayer().start();
      setOn(true);
    };
    window.addEventListener("pointerdown", resume, { once: true });
    return () => window.removeEventListener("pointerdown", resume);
  }, []);

  useEffect(() => () => player.current?.stop(), []);

  const toggle = (event: React.MouseEvent) => {
    event.stopPropagation();
    const p = getPlayer();
    if (p.playing) {
      p.stop();
      setOn(false);
      savePreference(false);
    } else {
      p.start();
      setOn(true);
      savePreference(true);
    }
  };

  return (
    <button
      type="button"
      className={`music-toggle ${on ? "on" : ""}`}
      onClick={toggle}
      onPointerDown={(e) => e.stopPropagation()}
      aria-pressed={on}
      aria-label={on ? "Muziek uit" : "Muziek aan"}
    >
      <span className="music-icon" aria-hidden="true">{on ? "♫" : "♪"}</span>
      {on ? "MUSIC ON" : "MUSIC OFF"}
    </button>
  );
};
