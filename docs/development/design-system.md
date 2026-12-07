# Design system

Student 360 uses **shadcn/ui** components styled with a centralized token set. The visual direction is inspired by the modern AWS Console (structured, compact, neutral surfaces, restrained blue actions). No AWS branding, assets or Cloudscape are used.

## Layers

| Layer | Responsibility |
|---|---|
| shadcn/ui (`src/components/ui`) | Component primitives + accessibility (Radix) |
| Tailwind CSS 4 | Styling/layout |
| Tokens (`src/app/globals.css`) | Colour, radius, focus |
| Shared components (`src/components/shared`, `src/components/layout`) | Student 360 UI patterns |

## Tokens

All colours are semantic CSS variables defined in `:root` (light) and `.dark` in `src/app/globals.css`, exposed to Tailwind through `@theme inline` as `--color-*`. Use utilities like `bg-card`, `text-muted-foreground`, `border-border`; **never hardcode hex/rgb colours in components**.

Source: shadcnspace "Dashboard Shell 01" (palette and shape language); AWS Console is the design philosophy (dense, structured, restrained).

Surface tokens: `background` (page), `sidebar`, `header`, `card` (panels), `elevated` (raised/popover surfaces). Light follows the reference: white page/cards/header, `oklch(0.985 0 0)` sidebar, navy-tinted neutral borders and text (hue ~261). Dark keeps the reference hue/chroma at lower lightness (page 0.12, sidebar 0.105, card 0.16, elevated 0.20) for an AWS-style dark. Blue (the Tailwind blue used by the reference) is the only accent: primary actions, links, active navigation, focus. Deliberate deviation: light `--input` is darker than the reference for visible control borders; primary uses blue-600 for AA contrast. The font stays Geist (no extra dependency).

Tokens: `background foreground card popover primary secondary muted accent destructive border input ring`, status tokens `success warning informational` (each with `-foreground`), `sidebar-*`, `chart-1..5`. Status colours mean the same everywhere (use only `StatusBadge` — icon + text, `inline` or `label` variant — and `Alert` variants `info|success|warning|destructive`; `Badge` has no status variants).

Shape follows the reference formulas with a smaller base (`--radius: 0.375rem`): `rounded-sm` 2px, `rounded-md` 4px (buttons, inputs, selects, badges), `rounded-lg` 6px (cards, panels, tables, menus, nav items), `rounded-xl` 10px (dialogs, drawers). No pills or larger radii. Controls are 32px high (`h-8`); `lg` buttons are 36px.

To change the palette, edit only `globals.css`, then review `/design-system` in both themes.

## Themes

`next-themes` is mounted once in the root layout (`ThemeProvider`: `attribute="class"`, `defaultTheme="system"`, `enableSystem`). Light/Dark set the `dark` class on `<html>` explicitly; System follows the OS `prefers-color-scheme` live. The choice is persisted in `localStorage`; next-themes injects a blocking script so there is no flash, and `<html suppressHydrationWarning>` avoids the expected class mismatch. Do not add a second theme state system.

Use `ThemeSwitcher` (header dropdown) or `ThemeToggleGroup`. Components reading the theme on render must wait until mounted (`useMounted`) to avoid hydration mismatches.

## Adding shadcn components

```
npx shadcn@latest add <component>
```

The `utils` alias is `@/lib/utils` (exports `cn`). After adding: restyle to the conventions above (compact height, `rounded-md` or smaller, `ring-2 ring-ring` focus, no hardcoded colours, no `shadow-xs`/heavy shadows), check `npm run lint` (generated code may need fixes), and show it on `/design-system`.

## Shared components

Put reusable, domain-agnostic UI in `src/components/shared` (e.g. `PageHeader`, `StatusBadge`, `EmptyState`, `DatePicker`, `ThemeSwitcher`) and frames in `src/components/layout` (`AppShell`). Domain-specific components belong in their domain module. Compose shadcn primitives; do not duplicate existing components. Pages use `PageHeader` (breadcrumbs, title, description, primary action) inside `AppShell`; only link routes that exist in `AppSidebar`.

## Focus and validation

- Focus: shadcn `focus-visible:ring-2 focus-visible:ring-ring` (theme-aware `--ring`). Never remove an outline without an equivalent ring.
- Validation: set `aria-invalid` on the control (styles border/ring with `destructive`) and render the message below in `text-xs text-destructive` linked to a `Label`.
- Never use native `<select>` or `<input type="date">`; use `Select`, `DropdownMenu`, `DatePicker` (Calendar + Popover).

## `/design-system`

Toasts are Sonner, top-right, compact, with a semantic accent strip and dismiss button (`src/components/ui/sonner.tsx`). Dark surfaces are low-chroma charcoal (background 0.13, card 0.17, elevated 0.21). Public page showing every themed component with working interactions (theme switching, Select, date picker, dialogs, toast, tabs, menus) and illustrative sample data (no database). Review new or changed UI there in Light and Dark before finishing. Playwright coverage: `tests/e2e/design-system.spec.ts`.
