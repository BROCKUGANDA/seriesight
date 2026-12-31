# Seriesight Design System

The authoritative visual and interaction system for Seriesight. It implements PRD Part E–F with the approved **New Year 2026 arena** direction and **JetBrains Mono** product typography (the earlier dark-only decision remains in force; there is no light theme).

## 1. Brand

- **Name:** Seriesight — “The series, in focus.”
- **Master mark:** five vertical signal marks passing through an aperture, representing the five games of a series.
- **Variants:** horizontal (`SeriesightWordmark`), stacked (`SeriesightStacked`), icon (`SeriesightSymbol`), monochrome (`mono` prop + `seriesight-mono*.svg`), favicon and loading mark.
- **Assets:** `public/brand/seriesight-symbol.svg`, `seriesight-wordmark.svg`, `seriesight-stacked.svg`, `seriesight-mono.svg`, `seriesight-mono-light.svg`, `seriesight-mono-dark.svg`, `favicon.svg`, PNG icons and OG image. `public/logo.svg` mirrors the current symbol.
- **Rule:** original Seriesight artwork only. No Cloud9, Riot Games or JetBrains logos appear in product identity.

## 2. Colour tokens (`src/app/globals.css`)

| Group | Tokens |
|---|---|
| Backgrounds | `--bg-void`, `--bg-primary`, `--surface-1`, `--surface-2`, `--surface-3` |
| Borders | `--border-subtle`, `--border-active`, `--border-glow` |
| Text | `--text-primary`, `--text-secondary`, `--text-muted`, `--text-disabled` |
| Accents | `--accent-cyan`, `--accent-gold`, `--accent-violet`, `--accent-indigo`, `--accent-magenta`, `--accent-green`, `--accent-amber`, `--accent-coral`, `--accent-white` |
| Gradients | `--gradient-signal`, `--gradient-series`, `--gradient-critical`, `--gradient-cosmic`, `--gradient-gold` |

Theme is **dark-only**: `:root` holds the dark palette, `<html>` is `dark`, `color-scheme: dark`. State is never conveyed by colour alone — every status pairs a label and glyph.

## 3. Typography

- **Family:** JetBrains Mono (Google Fonts via `next/font/google`) across headings, body, labels, code, tables and buttons, with system monospace fallback.
- **Weights:** 400/500 body, 600/700 labels and headings, 800 bold wordmark/hero.
- **Rules:** tabular numerals (`.tnum`) for metrics; 42px display / 32px H1 / 24px H2 / 18px H3 on public surfaces; compact 14–16px body inside analytics; 10–12px metadata in monospace; IDs, timestamps and technical metadata always monospace.

## 4. Spacing, radius and surfaces

- Base unit 4px; scale 4/8/12/16/20/24/32/40/48/64/80.
- Radius: controls 6px, cards 12px, large surfaces 16px, modals 20px, pills 999px.
- Surfaces: `game-panel` / `game-card` glass panels with gradient top hairlines, `game-input` focus halos, `shell-glass` chrome, `nav-drawer`, layered midnight aurora body background.
- Layout: 248px desktop sidebar, 64px command bar, max content width 1600px; responsive at 1280 / 1024 / 768 / 390px.

## 5. Iconography

First-party 24×24 SVG library in `src/components/icons/seriesight-icons.tsx`, 1.7 stroke, rounded joins, `currentColor`. Required set (25): aperture, opponent radar, pick, ban, hard Fearless, soft Fearless, TOP/JUNGLE/MID/BOT/SUPPORT, objective control, dragon, herald, baron, macro timeline, evidence source, confidence, match history, counterfactual simulation, data import, data integrity, series progression, team composition, risk warning. Generic controls may use Radix/shadcn primitives; primary identity stays first-party.

## 6. Motion, loaders and 3D

- Timing tokens (`motion-instant` 80ms, `motion-fast` 120ms, `motion-base` 180ms, `motion-medium` 280ms, `motion-large` 420ms, `motion-hero` 750ms) and easing curves live in `globals.css`.
- Micro-motion: press compression, hover illumination, active border trace, metric entrance, pick confirmation, ban elimination, tooltip/dialog/drawer fades, navigation underline, skeleton shimmer, turn trace, toast appearance, New Year burst.
- Four loaders in `src/components/loading/loaders.tsx`: `ApertureLoader`, `SignalSweep`, `SeriesAssembly`, `EvidenceReconstruction`.
- Skeletons in `src/components/common/skeletons.tsx`: `DashboardCardSkeleton`, `ChampionGridSkeleton`, `OpponentProfileSkeleton`, `DraftBoardSkeleton`, `MacroTimelineSkeleton`, `EvidenceRowsSkeleton`.
- **Series Core 3D** (`SeriesCore3D`): lazy-loaded Three.js five-ring aperture, DPR cap 2, IntersectionObserver + visibility pause, GPU resource disposal, subtle pointer camera parallax, reduced-motion bypass and SVG fallback (`SeriesCoreStage`). Used on landing, Command Center and Series Lab.
- **Haptics:** feature-detected `navigator.vibrate` pulses for pick/invalid/complete, in-app toggle in Settings, silent visual fallback on desktop, never fired on page load.

## 7. Component and state conventions

- Panels (`Panel`), stat tiles (`StatTile`), confidence badges, evidence chips, fixture badge, error state, empty state, skeleton blocks, dialogs/drawers via Radix/shadcn.
- Error handling: global `global-error.tsx`, route `error.tsx`, `not-found.tsx` (404), `loading.tsx` (Aperture), `/service-unavailable` (503), `/access-denied` (403), `/offline`, `/data-source-disconnected`; component-level `ComponentErrorBoundary`; `NetworkStatus` and `AccessDeniedNotice` in the app shell.
- Empty states always include a next action (clear filters, refresh, open scouting, data sources, etc.).
- Data provenance badges: fixture dataset label always visible; GRID provenance never mixed with fixture limitations.

## 8. Accessibility

- Skip-to-content link, visible `:focus-visible` outlines, keyboard-accessible navigation drawer with focus trap, command palette (`⌘K`/`Ctrl+K`), accessible dialog/drawer titles, labelled selects/inputs/buttons, `aria-current` for active navigation, `role="alert"` for errors, textual chart/table summaries, WCAG AA contrast, touch-safe target sizes (≥36–44px), reduced-motion support (`prefers-reduced-motion` collapses durations; 3D falls back to SVG).
- Dark-only decision recorded: user requested removal of light theme; dark is the single supported theme.
