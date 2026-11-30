# Seriesight — pitch

**One line:** Seriesight turns opponent history into a versioned, evidence-linked pre-match plan — so a coach walks into Fearless Draft already decided.

**Tagline:** The series, in focus.

---

## 60-second pitch

League of Legends coaches have minutes, not hours, between games. Under Fearless Draft, a pick that wins game one removes that champion for the rest of the series — and most teams are still tracking that on spreadsheets and memory.

Seriesight is a pre-match coaching workspace that closes that loop. It reads tournament history, turns pick and ban rates into tendencies with confidence intervals, and lets a coach play a full best-of-five draft where every action is validated and every restriction is tracked per side and per game. When a pick changes plan, the counterfactual simulator shows what it costs in game two before the match starts.

The difference is evidence. Every number carries an id you can click and trace to its denominator, confidence interval and limitations. Nothing is a black box, and no score pretends to be a win probability.

It is a working demo with a deterministic engine, 159 tests and a one-click fixture session — no registration, no data key. Open the series, focus the plan, and walk into ban phase already decided.

## Two-minute pitch

**The problem.** Preparing a series is a race against the clock. A coach has to know what an opponent favours on a patch and a side, which champions survive earlier games under Fearless rules, and what the team should do about it. That work happens across stat sites, spreadsheets and conversations. The moment game one ends, the plan has to be recomputed by hand.

**Who it is for.** Positional coaches, analysts and scouting staff preparing a best-of series — not solo-queue players. The workflow is pre-match only by design: it never touches the game client and never claims to be live.

**What we built.** Thirteen connected workspaces in one shell. Opponent Intelligence computes pick and ban frequency with Wilson intervals and labels observed facts separately from interpretation. The Macro Atlas breaks objectives down by interval and exposes a per-game timeline. The Draft Room runs a deterministic, validate-then-apply engine across BO1/BO3/BO5 with Hard, Soft and Standard Fearless, role assignment, undo/redo and version stamps that reject stale writes. The Series Lab carries restrictions across five games and simulates a pick swap so the coach can see its downstream cost.

**Why it is different.** Most tools show you a rate. Seriesight shows you the receipt. Every insight resolves to an `EV-` id with provenance, numerator and denominator, interval and limitations. Unknown dimensions are excluded rather than invented; missing coverage appears honestly as unavailable. Recommendations are transparent heuristics with component breakdowns, never a fabricated win probability.

**Proof it works.** A judge can open the demo, enter a fixture sandbox with one click, run a BO5 draft, finalize a game and inspect the Fearless ledger without an account or a GRID key. A smoke script creates its own sandbox, checks legal actions, persistence and stale-write rejection, then revokes its session. The repository ships 159 automated tests and a CI gate that also smoke-tests the production build.

**The close.** Seriesight is not trying to predict the match. It is trying to make the fifteen minutes before the match count — by turning what we know into a plan we can defend, and by showing our work every step of the way. The series, in focus.

---

## Claim discipline

Say this | Not this
---|---
"Illustrative fixture data, clearly labelled" | "Real Cloud9 / official GRID statistics"
"Explainable draft-suitability heuristics" | "Predicted win rate" or "AI picks the best comp"
"Pre-match planning, no game-client interaction" | "Automated drafting / in-game assistant"
"Demo workspaces persist draft sessions" | "Fully production-ready SaaS"
"Optional server-side GRID adapter, not configured here" | "Live data connected"

## Objection handling

- **"Is this real data?"** No — and the product says so everywhere. Fixtures are deterministic, independently authored and labelled. The GRID adapter is real and server-side; it needs a key and data terms we do not bundle.
- **"Is it a win predictor?"** No. A separate model exists but abstains without chronologically validated outcomes. Recommendation scores are transparent suitability heuristics with per-component breakdowns.
- **"Is it just a draft simulator?"** Draft is the core, but the differentiator is the evidence chain and the cross-game Fearless ledger with counterfactual reasoning. Those are what turn a simulator into a prep tool.
- **"Why JetBrains?"** The repository ships Junie rules, WebStorm run configurations and an ESLint inspection profile so the next engineer — human or agent — inherits the same quality loop instead of improvising one.

## Video scene map

The narrated demo is `download/seriesight-platform-demo.mp4` (2:48). Each scene snaps to a 120 BPM bar grid; order is the reliable reference, not exact seconds.

| # | Scene | Narration beat |
|---|---|---|
| 01 | Intro | Title, tagline, pre-match focus |
| 02 | Landing | From scouting to Fearless planning in one workspace |
| 03 | Sign-in | One-click fixture access, no registration |
| 04 | Command Center | Fixture-derived overview and evidence links |
| 05 | Opponent Intelligence | Tendencies with Wilson intervals and evidence |
| 06 | Draft Room | Deterministic Fearless engine across BO1/3/5 |
| 07 | Series Lab | One pick reshapes the next game |
| 08 | Playbook | Strategies and pre-match briefs |
| 09 | Player Hub | Roster form and development goals |
| 10 | VOD Review | Clip tagging and film sessions |
| 11 | Practice Planner | Scrims, drills, veto meetings |
| 12 | Macro Atlas | Objective analytics (silent b-roll) |
| 13 | Evidence Ledger | Provenance behind every number — closing beat |

Scenes 08–11 are memory-only demo surfaces; the narration says so. See `scripts/video/` for capture, narration and render scripts, and `download/README.md` for re-rendering.
