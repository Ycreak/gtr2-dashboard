import { useEffect, useState } from "react";
import classicCss from "./classic.css?inline";
import partyCss from "./party.css?inline";

// ==========================================
// THEMES
// Each theme is one stylesheet. Only the active one is in the page,
// so the two can use the same class names without clashing.
// ==========================================

export type Theme = "party" | "classic";

export const DEFAULT_THEME: Theme = "party";

const STYLESHEETS: Record<Theme, string> = {
  party: partyCss,
  classic: classicCss,
};

const STORAGE_KEY = "gtr2-theme";

const loadTheme = (): Theme => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "classic" || saved === "party" ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
};

const applyTheme = (theme: Theme) => {
  let style = document.getElementById("app-theme") as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = "app-theme";
    document.head.appendChild(style);
  }
  style.textContent = STYLESHEETS[theme];
  document.documentElement.dataset.theme = theme;
};

// Apply the saved theme before React renders, so the page never flashes unstyled.
const initialTheme = loadTheme();
applyTheme(initialTheme);

export const useTheme = (): [Theme, (theme: Theme) => void] => {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable (private mode); the switch still works.
    }
  }, [theme]);

  return [theme, setTheme];
};
