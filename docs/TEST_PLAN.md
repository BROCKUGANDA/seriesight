# Seriesight Test Plan

## Commands

```bash
bun run test          # Vitest unit + integration + contract suite (261 tests across 31 files)
bun run test:e2e      # Playwright flagship journeys (10 browser specs)
bun run lint          # ESLint
bun run typecheck     # TypeScript strict, whole repo
bun run verify        # Prisma generate + typecheck + lint + tests + schema validation
bun run build         # production standalone build
bunx vitest run tests/unit/draft-engine.test.ts   # focused example
```

Local development uses SQLite (`prisma/schema.prisma`) via `bun run db:push`; production uses PostgreSQL (`prisma/schema.production.prisma`) via `bunx prisma migrate deploy --schema prisma/schema.production.prisma`. The migration directory is PostgreSQL-only by design.

## Coverage map (PRD O1–O3)

### Unit — draft engine (`tests/unit/draft-engine.test.ts`)
- Ruleset structure: 20 ordered slots, 10 bans / 10 picks, first-rotation sides; custom sequences honoured verbatim; format → games/wins mapping.
- Custom rules: `restrictPicks` / `restrictBans` enforced separately; `restrictionsReset: "per_game"` clears cross-game carry; sequence validation rejects type/phase mismatch and backwards phases.
- State machine: first phase from sequence; pick during ban phase rejected **without board mutation**; wrong order rejected; duplicate pick rejected; banned champion cannot be picked; sequence exhaustion rejects further actions and completion.
- Events: team on the clock (`teamId`), side, order, phase, actor and prior session state version are recorded.
- Hard Fearless: picks of either team lock for both teams; propagation via `picksByTeam`.
- Soft Fearless: own picks locked, opponent picks open (per-side view); shared scope locks both; side-aware availability verified for both BLUE and RED perspectives.
- Undo/redo: rollback, exact re-application, illegal undo on empty board, redo without stack rejected, deterministic multi-cycle undo/redo, undone pick returns to pool.
- Finalization: incomplete sequence rejected; missing roles rejected with slot list; completion state immutable; `assignRole` validates champion capability and consumes no draft turn.

### Unit — persistence, analytics, macro and data (`tests/unit/analytics.test.ts`, `macro-atlas.test.ts`, `data-dragon.test.ts`, `draft-persistence.test.ts`)
- Wilson interval, confidence labels from n and CI width, recency half-life decay.
- Composition: known-dimension averaging, unknown dimension stays `null` and excluded, role-fill fit.
- Dataset integrity: deterministic fixture counts, explicit fixture labelling, BO5 presence, 10 picks + 10 bans per game, all five roles, Fearless respected where applicable, coverage gaps present.
- Scouting denominators exclude games the team did not play; side dependence; repeated compositions; insight→evidence binding; observed/interpretation separation; dynamic strategic briefing.
- Macro Atlas: all ten analytical modules, unavailable states for missing data, event sequence ordering, full-timeline interval support, scope metadata.
- Recommendations: 0–100 transparent weighted breakdown, configurable weight overrides, recency-weighted usage/priority, Wilson CIs aligned with pick-rate evidence, 3 picks / 3 bans / 2 compositions, unknown champions never recommended.
- Data Dragon: version discovery, historical patch selection, key+id normalization, fallback warnings.
- Draft persistence: custom sequence + reduced pool reload, role change preserving player, series reset, audit team/team version, optimistic concurrency single-winner + audit rollback, DB transaction rollback.
- Ingestion jobs (`tests/unit/datasources.test.ts`): six-stage fixture job persists workspace-scoped; failed job persists typed `VALIDATION_ERROR`; GRID error catalogue mapping specific codes; workspace isolation.

### Integration / contract (`tests/unit/api-and-provider.test.ts`, `grid-history.test.ts`, `grid-analytics.test.ts`, `organizations.test.ts`, `account-recovery.test.ts`, `billing-tenant.test.ts`, `production-readiness.test.ts`)
- Envelope shape for success and validation failure; missing evidence → 404; recommendation request validation.
- GRID adapter: host allowlist blocks non-allowlisted/non-HTTPS URLs; missing credentials fail fast; 401 never retried; 503 retried exactly 3 times; Retry-After honoured on 429; circuit breaker opens after repeated failures.
- Mapper/history: role normalization, participant resolution, unknown roles/objectives degraded with warnings instead of invented values, empty-series rejection, error normalization.
- Evidence builder: deterministic ids, input sensitivity, limitation labelling, grid vs fixture provenance separation.
- Tenant isolation: organizations, membership roles, invitations, workspace switching, draft invisibility across workspaces.
- SaaS operations: verification/reset tokens, payment tenant isolation, rate limiter, trusted proxy boundary, health checks.
- Integration fabric: outbound URL policy, signed webhooks, inbound signature/topic/payload validation, echo hop guard.
- GRID analytics: workspace-selected team/tournament/series/dashboard, evidence isolation, role non-inference, macro availability degradation.

### End-to-end (Playwright — `tests/e2e/flagship.spec.ts`, 10 specs)
1. Judge demo opens Command Center and canonical path routes.
2. Opponent Intelligence exposes evidence drawer; Evidence Ledger switches to live Evidence Graph.
3. Draft Room creates BO5 Hard Fearless, locks action, checks composition analysis (including role coverage), explicit Save confirms persistence, reload → Resume session restores board, completes Game 1.
4. Series Lab creates a board, Draft Room completes Game 1, Series Lab shows Game 2 preview (opponent tendencies, recomputed alternatives), then Reset series returns to empty Game 1.
5. Hard Fearless carries restrictions into Game 2 and Game 3.
6. Data-source failure (`/api/data-sources` 503) leaves fixture workspace usable with retry.
7. Draft undo, redo and stale-version 409 rejection keep board intact.
8. Normal/demo users denied `/admin` and `/api/admin/overview`; visible access-denied notice; `/access-denied` and `/service-unavailable` render.
9. Reduced motion renders SVG Series Core fallback (no canvas).
10. New Year arena theme is dark-only, JetBrains Mono-led, no theme toggle.

## Quality gates (PRD O4)

| Gate | Status |
|---|---|
| Type checking (strict) | `tsc --noEmit` clean |
| Lint | ESLint clean |
| Unit + integration + contract tests | 261/261 passing across 31 files |
| Production build | `next build` + standalone assembly verified |
| Browser journeys | Playwright specs above (run against production build, `PW_CHANNEL=msedge` for Edge) |
| Demo dataset accessible | fixture workspace fully functional without credentials |
| Accessibility | keyboard navigation, focus trap, skip link, aria labels, reduced-motion, non-colour indicators, responsive 390→1600px |
| Security | server-only credentials, allowlists, SSRF/DNS private-range blocking, CSRF origin checks, rate limits, CSP/HSTS headers, admin middleware + server layout + API guard |

## Known limitations

- GRID paths require real credentials and run in fixture mode in the public demo; public Open Access is non-commercial only.
- SQLite development uses `prisma db push`; only PostgreSQL has versioned migrations.
- Playwright specs use the production standalone build (`PORT` managed by `playwright.config.ts`).
- Reduced-motion collapses animation and uses the SVG Series Core fallback instead of WebGL/parallax.
- Light theme was intentionally removed per product direction; dark-only is verified by E2E.
- Junie/DataGrip execution evidence is limited to committed JetBrains configuration and `.junie/guidelines.md`; no Junie transcript is claimed.
