// Who gets the gold treatment. Matching ignores case and surrounding spaces.
const KERSJES_NAME = "kersjes";

export const isKersjes = (name: string | null | undefined): boolean =>
  (name ?? "").trim().toLowerCase() === KERSJES_NAME;

/** Row class for any table row that belongs to Kersjes. */
export const kersjesRowClass = (name: string | null | undefined): string =>
  isKersjes(name) ? "kersjes-row" : "";
