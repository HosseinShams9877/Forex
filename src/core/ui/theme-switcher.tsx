"use client";

import { Moon, Sun } from "lucide-react";

import { useTheme } from "@/core/providers/theme-provider";
import { cn } from "@/core/lib/cn";
import { useTranslator } from "@/core/i18n/client";

/** Runtime theme toggle — reads/writes <html data-theme> via ThemeProvider. */
export function ThemeSwitcher({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();

  const next = theme === "dark" ? "light" : "dark";
  const t = useTranslator();
  const label = t(next === "light" ? "Switch to light mode" : "Switch to dark mode");

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
      aria-label={label}
      title={label}
    >
      {theme === "dark" ? <Sun className="size-5" aria-hidden="true" /> : <Moon className="size-5" aria-hidden="true" />}
    </button>
  );
}
