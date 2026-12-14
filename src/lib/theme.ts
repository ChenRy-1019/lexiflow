/**
 * Light and dark themes.
 *
 * The theme is stored twice on purpose. `localStorage` is read by the inline
 * script in `index.html` before the first paint, which avoids a white flash on
 * every launch; the database copy is the durable one and is applied once the
 * backend answers, so the choice survives clearing browser storage.
 */

export type Theme = "light" | "dark";

/** Where the boot script looks for the last theme. */
export const THEME_STORAGE_KEY = "lexiflow.theme";

/** Whether `value` names a theme we can render. */
export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

/** Switch the document to `theme` and remember the choice for next launch. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // A locked-down profile can refuse storage; the theme still applies for
    // this run, it just will not be remembered before the app loads.
  }
}

/** The theme currently rendered. */
export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}
