import type { Theme } from "./useTheme";
import "./ThemeToggle.css";

const OPTIONS: Array<{ value: Theme; label: string }> = [
  { value: "party", label: "90s Party" },
  { value: "classic", label: "Classic" },
];

/** Two-way switch between the themes. Styled to work on top of either theme. */
export const ThemeToggle = ({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) => (
  <div className="theme-toggle" role="radiogroup" aria-label="Thema">
    {OPTIONS.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={theme === option.value}
        className={`theme-option ${theme === option.value ? "active" : ""}`}
        onClick={() => onChange(option.value)}
      >
        {option.label}
      </button>
    ))}
  </div>
);
