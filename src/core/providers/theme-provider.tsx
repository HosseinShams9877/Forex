"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type Theme = "light" | "dark";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = "fx_theme";

/**
 * Runtime theme provider. The actual <html data-theme> value is set by the
 * inline bootstrap script in the root layout *before* hydration, so this just
 * adopts that value and keeps it in sync afterwards.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");

  // Adopt whatever the bootstrap script already applied (avoids a flash and a
  // hydration mismatch — we never render the opposite theme client-side first).
  useEffect(() => {
    const applied = document.documentElement.dataset.theme;
    // One-time sync FROM the DOM (pre-hydration bootstrap script) into React
    // state — the external system is the source of truth here, not the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (applied === "dark" || applied === "light") setThemeState(applied);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage may be unavailable (private mode, disabled cookies) — variant
      // still applies for the session, just won't persist.
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme: () => setTheme(theme === "dark" ? "light" : "dark"),
    }),
    [theme, setTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within <ThemeProvider>.");
  return context;
}

/**
 * Runs synchronously in the initial HTML, before the first paint, so the
 * correct theme's CSS variables are in place before anything renders.
 * Kept in TS (not plain JS) so it is type-checked with everything else.
 */
export const themeBootstrapScript = `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="light";}})();`;
