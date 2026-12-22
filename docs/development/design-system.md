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

Source: shadcnspace "Dashboard Shell 01" (light palette, layout) and AWS Console (dark palette, component detailing: tabs, status labels, menus, tooltips, notifications).

Surface tokens: `background` (page), `sidebar`, `header`, `card` (panels), `elevated`/`popover` (raised surfaces). Light follows Dashboard Shell 01 structure with warm-neutral off-white surfaces (page ~#F5F5F1, sidebar ~#EFEEE9, cards ~#FCFCFA, elevated white, charcoal text). Typography is IBM Plex Sans (IBM Plex Mono for IDs and codes). Dark is deep warm charcoal modelled on the AWS Console (hue 85, near-zero chroma): page 0.17, sidebar 0.15, card 0.20, elevated 0.245. Primary buttons are neutral (near-black in light, near-white in dark); periwinkle (`informational`, `ring`) is reserved for info, selection, active navigation, links and focus. Semantic hues (green, amber, red, periwinkle, grey) are shared by both themes.

Tokens: `background foreground card popover primary secondary muted accent destructive border input ring`, status tokens `success warning informational` (each with `-foreground`), `sidebar-*`, `chart-1..9` and status chart tokens `chart-active|pending|inactive|suspended` (muted; used by the User Management overview). Status colours mean the same everywhere (use only `StatusBadge` — icon + text on a tinted background — and `Alert` variants `info|success|warning|destructive`; `Badge` has no status variants).

Shape follows the reference formulas with a smaller base (`--radius: 0.25rem`): `rounded-sm` 2px, `rounded-md` 3px (buttons, inputs, selects, badges), `rounded-lg` 4px (cards, panels, tables, menus, tooltips), `rounded-xl` 6px (dialogs, drawers). No pills or larger radii. Controls are 32px high (`h-8`); `lg` buttons are 36px.

To change the palette, edit only `globals.css`, then review the affected screens in both themes.

## Themes

`next-themes` is mounted once in the root layout (`ThemeProvider`: `attribute="class"`, `defaultTheme="system"`, `enableSystem`). With no saved choice the theme follows the OS `prefers-color-scheme` (first visit); the UI offers only Light and Dark, and picking one sets the `dark` class explicitly and persists it in `localStorage`, so later OS changes no longer override it; next-themes injects a blocking script so there is no flash, and `<html suppressHydrationWarning>` avoids the expected class mismatch. Do not add a second theme state system.

Use `ThemeSwitcher` (two-state Light/Dark toggle; reveal animation via `useThemeTransition`) or `ThemeToggleGroup`. Components reading the theme on render must wait until mounted (`useMounted`) to avoid hydration mismatches.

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

## Toasts and surfaces

Toasts are Sonner, top-right, compact, with a semantic accent strip and dismiss button (`src/components/ui/sonner.tsx`). Dark surfaces are warm charcoal (background 0.17, sidebar 0.15, card 0.20, elevated 0.245, hue 85) and primary buttons are near-white; periwinkle marks info, active navigation and focus. Public page showing every themed component with working interactions (theme switching, Select, date picker, dialogs, toast, tabs, menus) and illustrative sample data (no database). Review new or changed UI there in Light and Dark before finishing. Playwright coverage: `tests/e2e/design-system.spec.ts`.

## Delete impact dialog

`DeleteImpactDialog` (`src/components/shared/delete-impact-dialog.tsx`) is the only dialog for deletes with dependants: server preview table, acknowledgement checkbox, exact `DELETE` input, stale-preview refresh. Use `ConfirmDialog` for deletes without dependants only.
