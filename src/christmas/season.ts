const STORAGE_KEY = "gtr2-christmas";

/** The theme shows itself from 1 December up to and including 6 January. */
export const isChristmasSeason = (now: Date): boolean => {
  const month = now.getMonth();
  return month === 11 || (month === 0 && now.getDate() <= 6);
};

// Storage can be unavailable (private browsing, blocked cookies). The theme then
// still works, it just forgets the choice on the next visit.
export const readThemeEnabled = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
};

export const saveThemeEnabled = (enabled: boolean): void => {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Nothing to do: see above.
  }
};
