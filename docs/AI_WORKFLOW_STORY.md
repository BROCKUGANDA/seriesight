# Seriesight AI Workflow Story

This document records the actual tooling used to build Seriesight and what each tool contributed. It describes real engineering activity from this build — no invented productivity statistics.

## Tooling actually used

### Z.ai GLM agent (implementation agent)

Seriesight was implemented end-to-end by the Z.ai coding agent working directly in the repository. The workflow pattern that produced the best results was the one the PRD itself prescribes: **bounded tasks with acceptance criteria**, never "build the app". Concretely:

1. **Contracts before code.** The domain types (`src/domain/types.ts`), error catalogue and API envelope were written first and everything else was implemented against them.
2. **Pure core, verified early.** The fixture generator was smoke-tested with a scratch script (`/tmp/check-fx.ts`) the moment it compiled, which caught a role-starvation defect in Game 5 of hard-Fearless BO5s (a 60-champion pool can exhaust a role) before any UI existed. The fix — a deeper 80-champion catalogue plus a recorded degenerate-pool fallback — became a permanent fixture validator.
3. **Engine and analytics as pure functions.** Both were written to be testable without a server, which made the growing unit/integration/contract suite possible (currently 261 tests across 31 files) and made defects reproduce deterministically.

### Real bugs the verification loop caught

- **Denominator corruption (critical).** The scouting context initially included every game in the dataset in a team's denominators — games the team did not play. All pick rates were understated and a "composition repeated 23 times" insight was pure artifact (23 empty pick-sets). Caught by a targeted debug script, fixed by requiring team participation in `inFilters`, then locked in by an explicit denominator-correctness unit test.
- **Availability was not side-aware.** Under Soft Fearless (own scope), the engine marked the opponent's picks unavailable for everyone — wrong per tournament semantics. Refactored `availability()` to return a per-side view (`bySide.BLUE` / `bySide.RED`) with turn-aware aggregates, locked by tests from both teams' perspectives.
- **Nested interactive elements.** The evidence chip sat inside a tendency card `<button>` — invalid HTML that produced a hydration error and swallowed clicks. Restructured to `role="button"` + keyboard handlers, with `stopPropagation` on the chip.
- **Global evidence drawer.** Originally mounted only inside the Evidence Ledger page, so evidence chips on other pages silently did nothing. Moved to the app shell as a single global drawer.
- **React 19 effect discipline.** The linter flagged synchronous `setState` inside effects across five workspace files and the hash router. The router moved to `useSyncExternalStore`; data loading moved to deferred (`setTimeout(…, 0)`) fetch patterns — removing cascading renders rather than suppressing the rule.

### Agentic verification as the quality gate

Every phase ended with executed checks rather than assumptions: `tsc --noEmit`, ESLint, the Vitest suite, live `curl` probes against the API envelope, and finally an Agent Browser walkthrough that played a full 20-action BO5 draft through the real DOM (including undo/redo, role assignment, finalization, and Game 2 Fearless verification — exactly 10 restricted champions with provenance tooltips). The browser run surfaced the nested-button and drawer-mounting defects that static checks could not see.

### JetBrains tooling in this repository

The repository was opened and configured in a JetBrains IDE (WebStorm / IntelliJ family) for navigation, review and verification. The shareable part of that setup is **committed**, so a judge or teammate can reproduce it in under a minute. User-specific IDE state (`.idea/workspace.xml`, local history, shelved changes) stays ignored on purpose.

| JetBrains asset | Path | What it contributes |
|---|---|---|
| Junie agent rules | `.junie/guidelines.md` | The bounded-task protocol and module map used during the build, so follow-up Junie tasks inherit the same constraints. |
| Run configurations | `.idea/runConfigurations/*.xml` | One-click **Dev**, **Test**, **Typecheck**, **Lint**, **Verify** and **Build** from the IDE Run widget — the same scripts CI uses. |
| ESLint inspection profile | `.idea/inspectionProfiles/Project_Default.xml` | In-editor ESLint warnings from the same config as `bun run lint`. |
| Module / Node / VCS setup | `.idea/SERIESIGHT.iml`, `.idea/misc.xml`, `.idea/modules.xml`, `.idea/vcs.xml` | WebStorm resolves the `@/*` TypeScript paths, detects `bun` as the package manager, and maps the Git root for local history. |

Locally observed IDE activity during the build (not committed, because it is machine-specific): WebStorm created separate client- and server-side Next.js debug configurations, resolved the TypeScript service, detected ESLint, and pinned `bun` as the package manager. The implementation agent was Z.ai GLM; JetBrains tooling provided the IDE loop that reviewed and verified its output — the report above does not credit it with code it did not write.

**DataGrip** attaches directly to the Prisma-managed SQLite database (`prisma/db/seriesight.db`) for schema inspection of `DraftSessionRecord`, `DraftActionRecord`, `IngestionJobRecord`, `DataSourceConnectionRecord` and the `stateVersion` concurrency columns used by stale-write rejection.

**Judge checklist inside WebStorm**

1. Open the repository; run `bun install --frozen-lockfile` once.
2. Pick **Dev - Next.js** in the Run widget and open `http://localhost:3000/signin`.
3. Run **Test - Vitest**, **Typecheck - tsc**, **Lint - ESLint**, then **Verify - all gates** from the same widget.
4. Read `.junie/guidelines.md` to see the constraints every change is held to.
5. Attach the SQLite file in DataGrip and inspect `stateVersion` while playing a draft.

### `.junie/guidelines.md` (committed to the repository)

```markdown
# Junie guidelines for Seriesight
- Respect the layering: UI → API routes → services → domain. Domain and fixtures stay pure/deterministic.
- Never hardcode metric values; compute from the dataset and attach evidence ids.
- All mutations: Zod validation + expectedStateVersion check; errors via the catalogue in src/domain/errors.ts.
- Fixture data must always carry the fixture label; never mix it into official-data views.
- After any change: bun run lint && bun run typecheck && bun run test.
```

### Human-review boundaries

All AI-generated code was verified by executed tests and browser automation before acceptance; where the agent's output failed verification (denominators, side-awareness, hydration), the root cause was fixed rather than patched over, and regression tests were added for each defect.

### Fullstack completion pass

A follow-up audit compared the live tree against the PRD and closed remaining functional gaps: custom pick/ban restrictions and reset timing with phase validation; team/version-stamped action events; explicit draft save/resume and Series Lab next-game preview with per-team restriction ledger and series reset; configurable recommendation weights, recency-weighted scoring and GRID-safe provenance; persisted workspace-scoped ingestion jobs through all six stages; Data Dragon historical patch selection and key normalization; ten Macro Atlas modules over the full timeline; typed GRID error mapping; SSRF-safe webhook delivery; missing error/recovery pages, empty-state actions and dedicated skeletons. Verification ran `tsc --noEmit`, ESLint, 261 Vitest tests and the updated Playwright suite. JetBrains configuration committed here remains the shareable IDE setup; no Junie transcript is claimed.
