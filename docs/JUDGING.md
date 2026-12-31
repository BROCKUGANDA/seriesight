# Judge's guide: criteria → evidence

This page maps each judging criterion to something you can actually open, run or read. It is written to be checked, not taken on trust. Start at the [live fixture demo](https://seriesight.aiazimara.com/signin), click **Enter fixture demo**, and use the five-minute path below.

| Criterion | Status | Fastest proof |
|---|---|---|
| Technological Implementation | Strong | Deterministic domain engines, 208 Vitest cases, CI gates, committed JetBrains setup |
| Design | Strong | One coherent shell with 13 workspaces, shared design system, responsive + reduced-motion support |
| Potential Impact | Addressed, with stated limits | A specific pre-match coaching workflow, runnable end-to-end by a judge in minutes |
| Quality of the Idea | Strong | Evidence ledger, side-aware Fearless availability, counterfactual pick-swap simulator |
| Presentation | Addressed, with one caveat | 2:48 end-to-end video, [pitch script](PITCH.md), live demo; the checked-in MP4 predates a few script corrections |

---

## 1. Technological Implementation

**Question asked:** how thoroughly and skillfully are JetBrains tools used, and is the implementation genuine and non-trivial?

**JetBrains tooling, committed and reproducible**

- `.junie/guidelines.md` — the bounded-task protocol given to the coding agent.
- `.idea/runConfigurations/*.xml` — one-click Dev / Test / Typecheck / Lint / Verify / Build configurations that call the exact scripts CI calls.
- `.idea/inspectionProfiles/Project_Default.xml` — in-editor ESLint inspection.
- `.idea/SERIESIGHT.iml`, `.idea/misc.xml`, `.idea/modules.xml`, `.idea/vcs.xml` — WebStorm module, TypeScript/bun and Git setup.
- Full walkthrough and the honest division of labour between the AI agent and the IDE: [AI_WORKFLOW_STORY.md](AI_WORKFLOW_STORY.md). Open the repo in WebStorm and follow its judge checklist.

**Non-trivial implementation**

- `src/domain/draft/` — validate-then-apply draft state machine with event-sourced undo/redo, role assignment, Hard/Soft/Standard Fearless and per-side availability.
- `src/domain/analytics/` — explicit denominators, Wilson 95% intervals, documented recency half-life, component breakdowns for recommendations.
- `src/lib/providers/grid/` — allowlisted, bounded-retry, circuit-broken provider adapter; the UI never talks to GRID directly.
- Prisma persistence with SQLite for the demo and a versioned PostgreSQL migration path; `stateVersion` optimistic concurrency returns `DRAFT_STALE_VERSION` (409) on stale writes.
- Uniform API envelope with Zod-validated mutations, HTTP hardening in `next.config.ts`, and CI that runs typecheck, lint, tests, build and a standalone smoke test: [API_CONTRACTS.md](API_CONTRACTS.md), [TEST_PLAN.md](TEST_PLAN.md), [SECURITY.md](SECURITY.md).
- 208 Vitest cases across 23 files. Run them yourself with `bun run test`, or press **Test - Vitest** in WebStorm.

**Honest boundary:** this is a fixture-driven demo. There is no live GRID key in the submission; the Data Sources page deliberately shows `GRID_CREDENTIAL_MISSING`.

## 2. Design

**Question asked:** a complete, coherent product experience, not a proof of concept?

- A single App Router workspace shell (`src/components/shell/app-shell.tsx`) with persistent routes grouped as Prepare / Compete / Review / Operate, plus a `⌘K` command palette and mobile tab bar.
- The eight primary workspaces are described in the [README table](../README.md#what-is-implemented); the shell also exposes Playbook, Player Hub, VOD Review, Practice Planner, Integration Hub and pricing as secondary surfaces.
- Original SVG identity, dark New Year arena token system and JetBrains Mono typography documented in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md); state is always communicated by label + glyph + colour, and `prefers-reduced-motion` collapses animation.
- Loading, empty, partial-data and recovery states are first-class, including dedicated skeletons, component error boundary, offline/503/access-denied/data-source-disconnected pages. Two fixture games intentionally lack objective coverage and two lack player attribution so "unavailable" is designed, not hidden: [DATA_DICTIONARY.md](DATA_DICTIONARY.md).

**Honest boundary:** Playbook, Player Hub, VOD Review, Practice Planner, reports and scenarios persist per workspace through Prisma; fixture demo workspaces are isolated and clean up on account changes. GRID history persists only when a licensed coach imports it.

## 3. Potential Impact

**Question asked:** a credible, specific case for a real problem and audience — and does the demo actually show it?

- **Problem:** Fearless Draft makes a best-of-series plan obsolete after a handful of picks. Coaches must track which champions are gone for which side, in which game, while scouting tendencies and justifying every recommendation.
- **Audience:** League of Legends positional coaches, analysts and scouting staff preparing a series — not players looking for a solo-queue tool.
- **Why now:** Fearless formats are used in top-tier competition, and the workflow is still largely spreadsheet-and-memory work.
- **What is demonstrated:** pick a tournament, open opponent tendencies, trace any number to an evidence record, run a BO5 draft, finalize a game, then watch the restriction ledger and counterfactual simulator show how one earlier pick changes later-game availability. The exact clicks are the [judge walkthrough](../README.md#judge-walkthrough-5-minutes).
- **Independent check:** `node scripts/judge-smoke.mjs https://seriesight.aiazimara.com --draft` creates its own sandbox, verifies legal actions, persistence and stale-write rejection, then revokes the session.

**Honest boundary:** fixture records are illustrative and are explicitly **not** Cloud9 performance, official GRID data or live results. Recommendation scores are explainable heuristics, **not** win probabilities; the separate [win-probability model](WIN_PROBABILITY.md) abstains without validated training data.

## 4. Quality of the Idea

**Question asked:** creative, novel, and different from existing concepts?

- **Evidence ledger:** every insight and recommendation carries a deterministic `EV-XXXXXXXX` id resolving to provenance, numerator/denominator, confidence interval and limitations. Generic pick/ban sites report rates without this audit trail.
- **Side-aware Fearless availability:** locks are computed per side and per turn, so a champion unavailable to RED can still be available to BLUE. Most draft tools treat Fearless as a global ban list.
- **Counterfactual simulator:** swap an earlier pick and see the downstream availability change — a planning tool rather than a static draft replay.
- **Honest absence:** unknown composition dimensions are excluded rather than interpolated, and missing coverage surfaces as an explicit unavailable state instead of a fabricated number.
- **Scope discipline:** a pre-match tool by design — no client injection, no live-game action, no claim to licensed data.

See [DATA_DICTIONARY.md](DATA_DICTIONARY.md) and [ARCHITECTURE.md](ARCHITECTURE.md) for the mechanics.

## 5. Presentation

**Question asked:** does the video show the project working end-to-end, does the pitch say what/who/why, and is it easy to follow?

- **Video:** `download/seriesight-platform-demo.mp4` — 2:48, 1280×720, narrated walkthrough from landing to evidence, built entirely from captured app screens. `scripts/video/` holds the capture, narration and render scripts.
- **Pitch:** [PITCH.md](PITCH.md) — one-liner, 60-second and two-minute versions, the problem/audience/why beats, proof points, and objection handling.
- **Easy to follow:** the video order matches the judge walkthrough — Command Center → Opponent Intelligence → Draft Room → Series Lab → Macro Atlas → Evidence Ledger.
- **Live alternative:** judges who prefer not to watch can click **Enter fixture demo** at the demo URL and follow the README path.

**Caveat, stated openly:** the checked-in MP4 was rendered on 2026-11-18 from an earlier script. The current scripts in `scripts/video/` have been corrected to match the UI (the sign-in button is now **Enter fixture demo**, and the closing scene is the Evidence Ledger instead of pricing), and [PITCH.md](PITCH.md) is the canonical current narration. Re-render instructions are in `download/README.md`.

---

## Five-minute path for a judge

1. Open <https://seriesight.aiazimara.com/signin> → **Enter fixture demo**. No registration or GRID account.
2. **Command Center** — note the fixture badge; every number is computed from the dataset.
3. **Opponent Intelligence → Nova Vanguard** — open a tendency, click its evidence chip, read the provenance record.
4. **Draft Room** — create a BO5 session, play the draft, assign roles, **Finalize game**.
5. **Series Lab** — read the Fearless ledger, then run the counterfactual pick swap.
6. **Data Sources** — run the staged fixture import and observe the honest `GRID_CREDENTIAL_MISSING` state.
7. **Evidence Ledger** — filter any record behind any number you saw.

## Links

[Architecture](ARCHITECTURE.md) · [API contracts](API_CONTRACTS.md) · [Data dictionary](DATA_DICTIONARY.md) · [GRID integration](GRID_INTEGRATION.md) · [Test plan](TEST_PLAN.md) · [Security review](SECURITY_REVIEW.md) · [AI workflow story](AI_WORKFLOW_STORY.md) · [Pitch](PITCH.md)
