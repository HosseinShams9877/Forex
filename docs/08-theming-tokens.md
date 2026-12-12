# 08 — Theming Token Inventory

Everything lives in `src/app/globals.css`. Tailwind's `theme.extend` maps utility classes to
`var(--…)` so **editing `globals.css` is the only step needed to re-theme the app**.
Components contain zero color literals — only token-backed classes.

## Theme mechanism

- `:root` = the **light** theme (also the default, so the page is never a flash of wrong theme).
- `[data-theme="dark"]` (set on `<html>` before paint by `ThemeProvider` + an inline bootstrap
  script that reads `localStorage` — no FOUC) overrides the same variables.
- Additional themes (e.g. `[data-theme="midnight"]`) are additive: declare the variable block,
  add the key to `ThemeProvider`'s registry. Nothing else changes.
- Switcher state persists in `localStorage` and defaults to the OS preference (`prefers-color-scheme`).
- Tailwind dark-mode strategy is `selector`-driven off the same attribute — but we write our
  tokens as CSS variables so Tailwind's `dark:` variants are rarely needed at all.

---

## Full variable inventory (must all be defined for light + dark)

### Color — surface & text

| Variable | Purpose |
| --- | --- |
| `--color-background` | page background |
| `--color-foreground` | default text on background |
| `--color-surface` | card / panel background |
| `--color-surface-foreground` | text on surface |
| `--color-surface-muted` | muted block / table stripe background |
| `--color-muted` | muted text (secondary labels) |
| `--color-subtle` | faintest text (timestamps, captions) |
| `--color-border` | default borders, dividers, input borders |
| `--color-border-strong` | emphasized borders (hover, focus rings) |
| `--color-input` | input background |
| `--color-overlay` | dialog/scrim backdrop |

### Color — brand & feedback (each with `*-foreground` for text on it)

| Variable | Purpose |
| --- | --- |
| `--color-primary` | brand (CTA buttons, active nav) |
| `--color-primary-foreground` | text on primary |
| `--color-primary-hover`, `--color-primary-active` | interaction states |
| `--color-primary-muted` | tinted backgrounds (badges, chips, selected rows) |
| `--color-secondary` | secondary actions |
| `--color-secondary-foreground`, `--color-secondary-hover` | |
| `--color-accent` | highlights, featured content |
| `--color-accent-foreground` | |
| `--color-success` | paid/enrolled/published |
| `--color-success-foreground` | |
| `--color-warning` | pending/draft |
| `--color-warning-foreground` | |
| `--color-danger` | failed/refunded/destructive |
| `--color-danger-foreground` | |
| `--color-info` | informational banners |
| `--color-info-foreground` | |

### Module accents (optional per-module tint — one variable each)

| Variable | Used by |
| --- | --- |
| `--color-analysis`, `--color-analysis-foreground` | analysis nav/chips/cards |
| `--color-trades`, `--color-trades-foreground` | trades |
| `--color-blog`, `--color-blog-foreground` | blog |
| `--color-courses`, `--color-courses-foreground` | courses |

Each module reads `text-analysis` etc. — swapping a module's personality = one variable edit.

### Charts (analytics)

`--color-chart-1` … `--color-chart-6` — distinct, theme-aware series colors (and their
`-foreground` for on-bar labels).

### Semantic aliases

`--color-ring` (focus ring), `--color-link`, `--color-link-hover`, `--color-skeleton`
(loading shimmer base), `--color-skeleton-highlight`, `--color-selection` (`::selection`).

### Opacity utilities

`--color-scrim` (modal), `--color-disabled-foreground`, `--color-disabled-background`.

### Spacing scale

`--space-0 … --space-1 … --space-96` in a 4px rhythm:
`0, 1(2px? no — see below), 0.5(2px), 1(4px), 2(8px), 3(12px), 4(16px), 5(20px), 6(24px),
8(32px), 10(40px), 12(48px), 16(64px), 20(80px), 24(96px)`.
Consumed as `p-4` via Tailwind mapping AND available as `var(--space-4)` in custom CSS.

### Radii

`--radius-none 0px`, `--radius-sm 4px`, `--radius-md 6px`, `--radius-lg 8px`, `--radius-xl 12px`,
`--radius-2xl 16px`, `--radius-full 9999px`, plus `--radius-card = var(--radius-xl)`.

### Shadows

`--shadow-xs, --shadow-sm, --shadow-md, --shadow-lg, --shadow-xl` and
`--shadow-focus` (a glow used by focus-visible styling).

### Typography

| Variable | Purpose |
| --- | --- |
| `--font-sans`, `--font-mono` | family stacks (with `--font-sans-var` for feature settings) |
| `--font-size-xs … --font-size-3xl` | `12 / 14 / 15 / 16 / 18 / 20 / 24 / 30 / 36 / 48px` |
| `--line-height-tight / normal / relaxed` | `1.2 / 1.5 / 1.75` |
| `--font-weight-normal / medium / semibold / bold` | `400 / 500 / 600 / 700` |
| `--letter-spacing-tight / normal / wide` | |
| `--prose-body`, `--prose-heading`, `--prose-link`, `--prose-code-bg`, `--prose-quote-border`, `--prose-border` | markdown article styling |

`--prose-*` makes the markdown renderer theme-aware without a Tailwind typography plugin dependency.

### Layout

`--container-page` (max content width, e.g. `1200px`), `--container-narrow` (`720px`, articles),
`--header-height`, `--sidebar-width` (admin), `--content-gutter` (mobile page gutter, `16px`).

### Z-index scale

`--z-base 0`, `--z-dropdown 1000`, `--z-sticky 1100`, `--z-header 1200`, `--z-overlay 1300`,
`--z-dialog 1400`, `--z-toast 1500`, `--z-tooltip 1600`. No ad-hoc z-indexes anywhere else.

### Motion

`--transition-fast 120ms`, `--transition-base 180ms`, `--transition-slow 280ms`,
`--ease-standard`, `--ease-in-out`, and `--motion-reduce` behavior via
`@media (prefers-reduced-motion: reduce)` (all transitions → `0.01ms`).

### Breakpoints

Tailwind's standard `sm/md/lg/xl/2xl` are used directly (they are layout constants, not theme
tokens — documenting the choice so nobody waits for a variable that doesn't exist).

---

## Tailwind wiring (shape of the final config)

```ts
// tailwind.config.ts — sketch
extend: {
  colors: {
    background: "var(--color-background)",
    foreground: "var(--color-foreground)",
    surface: { DEFAULT: "var(--color-surface)", foreground: "var(--color-surface-foreground)" },
    primary: { DEFAULT: "var(--color-primary)", foreground: "var(--color-primary-foreground)", hover: "var(--color-primary-hover)" },
    // …aliases for every token above
  },
  borderRadius: { sm: "var(--radius-sm)", /* … */ },
  boxShadow: { sm: "var(--shadow-sm)", /* … */ },
  spacing: { /* mapped onto the --space-* scale */ },
  zIndex: { dropdown: "var(--z-dropdown)", /* … */ },
  fontFamily: { sans: "var(--font-sans)", mono: "var(--font-mono)" },
}
```

Rule of review: `grep -E "#[0-9a-fA-F]{3,8}|rgb\(" src/**` outside `globals.css` must return nothing.
