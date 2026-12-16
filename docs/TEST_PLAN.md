# Seriesight Test Plan

## Commands

```bash
bun run test        # Vitest unit + integration + contract suite (238 tests across 28 files)
bun run test:e2e    # Playwright flagship browser journeys (3 specs; builds and starts standalone)
bun run lint        # ESLint (0 problems)
bun run typecheck   # TypeScript strict, whole repo (0 errors)
bun audit           # dependency advisories (0 vulnerabilities)
bun run db:push     # recreate SQLite schema
```

## Coverage map (PRD O1–O3)

### Unit — draft engine (`tests/unit/draft-engine.test.ts`)
- Ruleset structure: 20 ordered slots, 10 bans / 10 picks, first-rotation sides; custom sequences honoured verbatim; format → games/wins mapping.
- State machine: starts in `BAN_PHASE_1`; pick during ban phase rejected **without board mutation**; wrong order rejected; duplicate pick rejected; banned champion cannot be picked; sequence exhaustion rejects further actions and completion.
- Hard Fearless: picks of either team lock for both teams; propagation via `picksByTeam`.
- Soft Fearless: own picks locked, opponent picks open (per-side view); shared scope locks both; side-aware availability verified for both BLUE and RED perspectives.
- Undo/redo: rollback, exact re-application, illegal undo on empty board, redo without stack rejected, deterministic multi-cycle undo/redo, undone pick returns to the pool.
- Finalization: incomplete sequence rejected; missing roles rejected with slot list; completion state immutable; `assignRole` validates champion capability and consumes no draft turn.

### Unit — analytics & dataset (`tests/unit/analytics.test.ts`)
- Wilson interval: known 7/10 reference bounds, [0,1] clamping, empty-denominator null behaviour.
- Confidence labels from n and CI width (never from the value); recency half-life decay (1 → 0.5 → 0.25).
- Composition: known-dimension averaging, unknown dimension stays `null` and score still computes, role-fill fit bonus.
- Dataset integrity: deterministic counts, fixture labelling, BO5 presence, 10 picks + 10 bans per game with no duplicate champion, all five roles per team, Fearless respected across Masters Invitational games, reuse allowed in standard tournaments, engine has no hidden cross-game memory, sorted event timelines, deliberate coverage gaps present, champion catalogue depth ≥ 70.
- Scouting context: **denominator correctness** (only games the team played), explicit denominators on every rate, signature-pick detectability, side dependence, insight→evidence binding, observed/interpretation separation, macro metrics derived from events not match winners, filter compliance.
- Macro calculators: first-dragon/first-turret numerators cross-checked against raw events; herald/baron denominators restricted to games containing the event; interval bucket labels.
- Recommendations: full contract (id, score, breakdown, explanation, evidence, CI, factors, alternatives, provenance), weighted-component transparency, unavailable champions never recommended, ban candidates derive from opponent usage only, Fearless pool adaptation, exactly two alternative comps.

### Integration / contract (`tests/unit/api-and-provider.test.ts`)
- Envelope shape for success and validation failure (live against the running server).
- GRID adapter: host allowlist blocks non-allowlisted/non-HTTPS URLs; missing credentials fail fast; 401 never retried; 503 retried exactly 3 times; Retry-After honoured on 429 (≥1 s observed); circuit breaker opens after repeated failures.
- Mapper: role normalization, participant resolution, unknown roles/objectives degraded with warnings instead of invented values, empty-series rejection, error normalization into the catalogue.
- Evidence builder: deterministic ids, input sensitivity, limitation labelling, ledger dedupe.
- Counterfactual: divergent restriction sets, removal validation.

### Unit — production readiness (`tests/unit/production-readiness.test.ts`)
- Database health probe executes a real query and schema-sensitive lookup; fixture health reports dataset counts.
- `/api/health` returns `200 healthy` with check detail; dependency failure returns `503 SERVICE_UNAVAILABLE` through the uniform envelope.
- Shared-store rate limiter allows up to the configured limit, then throws `RATE_LIMITED` with `Retry-After` metadata.
- Forwarded client addresses are trusted only when `TRUST_AUTH_PROXY=true`.
- PostgreSQL baseline migration is present and includes the operational and draft tables.

### Integration — tenant foundation (`tests/unit/organizations.test.ts`)
- New coaches receive a personal organization with an owner membership and matching workspace.
- An owner can create a team organization and invite a coach; the invitee accepts with a one-time token.
- Switching sessions into the team workspace changes `currentWorkspace()` only after membership verification.
- Draft sessions created in the owner's personal workspace remain invisible (404) to the team member.

### Integration — SaaS operations
- `tests/unit/account-recovery.test.ts`: verification email token, email confirmation, password-reset request, single-use token, session revocation, and login with the new password.
- `tests/unit/billing-tenant.test.ts`: payment intents, verification and payment history are invisible across workspaces.
- `scripts/backup-restore-drill.mjs`: operator-run restore verification against a disposable PostgreSQL database.

### End-to-end (Playwright + manual verification)
`tests/e2e/flagship.spec.ts` automates three flagship browser journeys against the production standalone build:

1. **Judge demo + evidence** → enter fixture demo, open Opponent Intelligence, inspect an evidence record in the global drawer, and switch the Evidence Ledger to the live Evidence Graph.
2. **Draft Room** → create a BO5 session, lock a legal ban on the deterministic turn, undo it, and verify the board returns to the validated empty state.
3. **Series Lab + Risk Radar** → create a series board, open the persisted Decision Tree tab, then verify Risk Radar calculates live findings for the saved session.

The complete PRD O3 journey set (full 20-action draft finalize, Hard Fearless Game 2 propagation, counterfactual swap and stale-version rejection) remains covered by unit/integration tests and API smoke (`scripts/judge-smoke.mjs --draft`).

## Quality gates (PRD O4)

| Gate | Status |
|---|---|
| Type checking (strict) | clean |
| Lint | clean |
| Unit + integration + contract tests | 238/238 passing |
| Dependency audit | 0 vulnerabilities across 707 resolved packages |
| Production build | `next build` + standalone assembly verified locally and in CI |
| Demo dataset accessible | fixture workspace fully functional without credentials |
| Browser journeys | 3 automated Playwright specs passing; full six-journey set manually verified |
| Accessibility | keyboard navigation, visible focus, aria labels on interactive elements, non-colour state indicators, reduced-motion support, responsive 390→1600 px |

## Known limitations

- Playwright specs are not bundled (the sandbox preview exposes a single route and the dev harness manages the server); journey 1–6 are verified with browser automation and documented above.
- The 3D Series Core ships as the PRD-specified CSS/SVG fallback path; no WebGL dependency.
- GRID paths require real credentials and therefore run in fixture mode in the public demo.
