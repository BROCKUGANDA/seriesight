/**
 * Report builders — deterministic, evidence-linked content assembled from
 * services' normalized domain objects. Every numeric fact carries its sample
 * size or numerator/denominator; nothing is invented when data is missing.
 */
import type { DraftSession, EvidenceRecord, MetricStat, Recommendation, Role } from "@/domain/types";
import { formatPct } from "@/domain/analytics/stats";
import { championHistory, championName, winRate } from "@/domain/selfscout/analytics";
import { formatTimestamp } from "@/domain/vod/links";

export const REPORT_TYPES = [
  "opponent-scouting",
  "macro-analysis",
  "draft-preparation",
  "series-strategy",
  "self-scout",
  "player-profile",
  "post-match-review",
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_TYPE_LABEL: Record<ReportType, string> = {
  "opponent-scouting": "Opponent scouting",
  "macro-analysis": "Macro analysis",
  "draft-preparation": "Draft preparation",
  "series-strategy": "Series strategy",
  "self-scout": "Self-scout",
  "player-profile": "Player profile",
  "post-match-review": "Post-match review",
};

export interface ReportFact {
  label: string;
  value: string;
  evidenceId?: string;
}

export interface ReportSection {
  heading: string;
  summary: string;
  facts: ReportFact[];
  bullets: string[];
  evidenceIds: string[];
}

export interface ReportContent {
  generatedAt: string;
  type: ReportType;
  title: string;
  subject: { id: string; label: string } | null;
  provenance: { provider: "fixture" | "grid"; label: string; warnings: string[] };
  sections: ReportSection[];
  limitations: string[];
}

export interface ReportProvenance {
  provider: "fixture" | "grid";
  label: string;
  warnings: string[];
}

function ciText(ci: { lower: number; upper: number } | null | undefined): string {
  return ci ? `, 95% CI ${formatPct(ci.lower)}–${formatPct(ci.upper)}` : "";
}

function statText(stat: MetricStat): string {
  return `${formatPct(stat.value)} (${stat.numerator}/${stat.denominator}, n=${stat.sampleSize}${ciText(stat.confidence)}, ${stat.strength} confidence)`;
}

function makeContent(input: {
  type: ReportType;
  title: string;
  subject: { id: string; label: string } | null;
  provenance: ReportProvenance;
  sections: ReportSection[];
  limitations?: string[];
}): ReportContent {
  const limitations = [...new Set([input.provenance.label, ...input.provenance.warnings, ...(input.limitations ?? [])].filter(Boolean))];
  return {
    generatedAt: new Date().toISOString(),
    type: input.type,
    title: input.title,
    subject: input.subject,
    provenance: input.provenance,
    sections: input.sections,
    limitations,
  };
}

/* ------------------------------------------------------------------ opponent scouting */

export interface ScoutingProfileInput {
  provider: "fixture" | "grid";
  label: string;
  warnings: string[];
  team: { id: string; name: string; shortName: string; region: string };
  summary: {
    gamesAnalyzed: number;
    eligibleGames: number;
    record: { wins: number; losses: number };
    coverage: { objectives: number; players: number; draft: number };
    patchDistribution: Record<string, number>;
  };
  usage: { displayName: string; primaryRole: string; picks: number; bans: number; firstRotationPicks: number; pickRate: MetricStat }[];
  insights: {
    id: string;
    insightType: string;
    title: string;
    summary: string;
    observation: string;
    interpretation: string | null;
    metric: MetricStat;
    side: string;
    patchContext: string;
    evidenceId: string;
  }[];
  evidenceCount: number;
}

export function buildOpponentScoutingContent(input: {
  title: string;
  profile: ScoutingProfileInput;
}): ReportContent {
  const { profile } = input;
  const patches = Object.entries(profile.summary.patchDistribution)
    .map(([patch, count]) => `${patch}: ${count}`)
    .join(", ") || "unknown";
  const topUsage = [...profile.usage].sort((a, b) => b.picks + b.bans - (a.picks + a.bans)).slice(0, 8);
  const insights = profile.insights.slice(0, 6);
  return makeContent({
    type: "opponent-scouting",
    title: input.title,
    subject: { id: profile.team.id, label: profile.team.name },
    provenance: { provider: profile.provider, label: profile.label, warnings: profile.warnings },
    sections: [
      {
        heading: "Opponent overview",
        summary: `${profile.team.name} (${profile.team.shortName}) with ${profile.summary.gamesAnalyzed} analyzed games; denominators below count only games this team played.`,
        facts: [
          { label: "Games analyzed", value: `${profile.summary.gamesAnalyzed}` },
          { label: "Draft-eligible games", value: `${profile.summary.eligibleGames}` },
          { label: "Record in filtered data", value: `${profile.summary.record.wins}–${profile.summary.record.losses}` },
          { label: "Objective coverage", value: `${profile.summary.coverage.objectives} games` },
          { label: "Player attribution", value: `${profile.summary.coverage.players} games` },
          { label: "Patch distribution", value: patches },
          { label: "Evidence records", value: `${profile.evidenceCount}` },
        ],
        bullets: [],
        evidenceIds: [],
      },
      {
        heading: "Signature tendencies",
        summary:
          insights.length > 0
            ? `${profile.insights.length} evidence-backed tendencies detected; top ${insights.length} shown with sample size and confidence.`
            : "No tendencies met the minimum sample threshold in the filtered data.",
        facts: insights.map((insight) => ({
          label: `${insight.title} (${insight.side} · ${insight.patchContext})`,
          value: statText(insight.metric),
          evidenceId: insight.evidenceId,
        })),
        bullets: insights.map((insight) => `${insight.title}: ${insight.observation}`),
        evidenceIds: [...new Set(insights.map((insight) => insight.evidenceId))],
      },
      {
        heading: "Champion priority",
        summary: `Top champion usage among ${profile.usage.length} champion${profile.usage.length === 1 ? "" : "s"} with recorded activity. Pick rate denominator = draft-eligible games (${profile.summary.eligibleGames}).`,
        facts: topUsage.slice(0, 5).map((usage) => ({
          label: usage.displayName,
          value: `${usage.picks} picks, ${usage.bans} bans · pick rate ${statText(usage.pickRate)}`,
        })),
        bullets: topUsage.map(
          (usage) =>
            `${usage.displayName} (${usage.primaryRole}): ${usage.picks} picks, ${usage.bans} bans, ${usage.firstRotationPicks} first-rotation.`,
        ),
        evidenceIds: [],
      },
    ],
    limitations: ["Recommendation scores are draft-suitability heuristics, not predicted win probabilities."],
  });
}

/* ------------------------------------------------------------------ macro analysis */

export interface MacroAnalysisInput {
  provider: "fixture" | "grid";
  label: string;
  warnings: string[];
  teamId: string;
  gamesAnalyzed: number;
  objectiveCoverage: number;
  modules: {
    id: string;
    title: string;
    description: string;
    status: "available" | "unavailable";
    unavailableReason?: string;
    stat: MetricStat | null;
    gameIds: string[];
  }[];
  intervals: { label: string; dragons: number; heralds: number; barons: number; turrets: number; kills: number; gamesContributing: number }[];
  sequences?: { pattern: string[]; occurrences: number; gameIds: string[] }[];
}

export function buildMacroContent(input: {
  title: string;
  teamName: string;
  analysis: MacroAnalysisInput;
}): ReportContent {
  const { analysis } = input;
  const available = analysis.modules.filter((m) => m.status === "available" && m.stat);
  const unavailable = analysis.modules.filter((m) => m.status === "unavailable" || !m.stat);
  const sequences = analysis.sequences ?? [];
  return makeContent({
    type: "macro-analysis",
    title: input.title,
    subject: { id: analysis.teamId, label: input.teamName },
    provenance: { provider: analysis.provider, label: analysis.label, warnings: analysis.warnings },
    sections: [
      {
        heading: "Coverage overview",
        summary: `${analysis.objectiveCoverage} of ${analysis.gamesAnalyzed} analyzed games carry objective event timelines.`,
        facts: [
          { label: "Games analyzed", value: `${analysis.gamesAnalyzed}` },
          { label: "Objective coverage", value: `${analysis.objectiveCoverage}/${analysis.gamesAnalyzed} games` },
          { label: "Available modules", value: `${available.length}` },
          { label: "Unavailable modules", value: `${unavailable.length}` },
        ],
        bullets: unavailable.map((m) => `${m.title}: unavailable — ${m.unavailableReason ?? "no eligible observations in this filter"}`),
        evidenceIds: [],
      },
      {
        heading: "Objective modules",
        summary: available.length > 0 ? `${available.length} module${available.length === 1 ? "" : "s"} produced a stat from eligible events.` : "No macro modules had enough observation coverage.",
        facts: available.map((m) => ({
          label: m.title,
          value: `${statText(m.stat!)} · ${m.gameIds.length} game${m.gameIds.length === 1 ? "" : "s"}`,
        })),
        bullets: available.map((m) => `${m.title}: ${m.description}`),
        evidenceIds: [],
      },
      {
        heading: "Interval breakdown",
        summary: "Events grouped into configured match-time buckets from recorded timestamps.",
        facts: [],
        bullets: analysis.intervals.map(
          (row) =>
            `${row.label}: dragons ${row.dragons}, heralds ${row.heralds}, barons ${row.barons}, turrets ${row.turrets}, kills ${row.kills} (games contributing ${row.gamesContributing})`,
        ),
        evidenceIds: [],
      },
      {
        heading: "Strategic sequences",
        summary:
          sequences.length > 0
            ? `${sequences.length} recurring ordered event pattern${sequences.length === 1 ? "" : "s"} met the minimum observation threshold. Correlation only — never causation.`
            : "No recurring event sequence met the minimum observation threshold.",
        facts: [],
        bullets: sequences.map(
          (sequence) => `${sequence.pattern.join(" → ")}: ${sequence.occurrences} occurrence${sequence.occurrences === 1 ? "" : "s"} (games ${sequence.gameIds.join(", ")})`,
        ),
        evidenceIds: [],
      },
    ],
  });
}

/* ------------------------------------------------------------------ draft + series */

export interface DraftRecommendationsInput {
  picks: Recommendation[];
  bans: Recommendation[];
  alternatives: { championIds: string[]; score: number | null; missingRoles: Role[] }[];
}

export interface RestrictionRowInput {
  gameNumber: number;
  introducedByTeam: Record<string, string[]>;
  poolRemaining: number;
  restrictedNext: string[];
}

function recommendationFacts(items: Recommendation[], limit = 3): ReportFact[] {
  return items.slice(0, limit).map((rec) => ({
    label: `${rec.candidateName} (${rec.recommendationType})`,
    value: `score ${rec.score}/100 · sample n=${rec.sampleSize}${ciText(rec.confidenceInterval)}${rec.patchContext ? ` · patched ${rec.patchContext}` : ""}`,
    evidenceId: rec.supportingEvidence[0]?.id,
  }));
}

function recommendationBullets(items: Recommendation[], limit = 3): string[] {
  return items.slice(0, limit).map((rec) => {
    const positives = rec.positiveFactors.length > 0 ? rec.positiveFactors.join("; ") : "none recorded";
    const risks = rec.riskFactors.length > 0 ? rec.riskFactors.join("; ") : "none recorded";
    const alternatives = rec.alternatives.length > 0 ? rec.alternatives.join(", ") : "none";
    return `${rec.candidateName}: ${rec.explanation} Trade-offs — positives: ${positives}; risks: ${risks}; alternatives: ${alternatives}.`;
  });
}

function recommendationEvidenceIds(items: Recommendation[]): string[] {
  return [...new Set(items.flatMap((rec) => rec.supportingEvidence.map((evidence) => evidence.id)))];
}

function restrictionSection(restrictions: RestrictionRowInput[]): ReportSection {
  return {
    heading: "Fearless restriction ledger",
    summary: `${restrictions.length} game row${restrictions.length === 1 ? "" : "s"} tracked for this session. Bans are separate from picks and never inherited as Fearless restrictions.`,
    facts: restrictions.map((row) => ({
      label: `Game ${row.gameNumber}`,
      value: `introduced picks ${Object.values(row.introducedByTeam).flat().length}; remaining pool ${row.poolRemaining}; restricted next ${row.restrictedNext.length}`,
    })),
    bullets: restrictions.map((row) => {
      const introduced = Object.entries(row.introducedByTeam)
        .map(([teamId, champions]) => `${teamId}: ${champions.join(", ") || "none"}`)
        .join(" | ");
      return `Game ${row.gameNumber} — picks locked: ${introduced || "none"}; next-game restrictions: ${row.restrictedNext.length > 0 ? row.restrictedNext.slice(0, 12).join(", ") : "none"}${row.restrictedNext.length > 12 ? "…" : ""}.`;
    }),
    evidenceIds: [],
  };
}

export function buildDraftPreparationContent(input: {
  title: string;
  session: DraftSession;
  recommendations: DraftRecommendationsInput;
  restrictions: RestrictionRowInput[];
  provenance: ReportProvenance;
}): ReportContent {
  const { session, recommendations, restrictions } = input;
  const currentGame = session.games.find((g) => g.gameNumber === session.currentGame);
  const actionCount = session.games.reduce((sum, game) => sum + game.actions.length, 0);
  return makeContent({
    type: "draft-preparation",
    title: input.title,
    subject: { id: session.id, label: `vs ${session.opponentTeamId} · ${session.format}` },
    provenance: input.provenance,
    sections: [
      {
        heading: "Session configuration",
        summary: `Draft session vs ${session.opponentTeamId} (${session.format}); ${actionCount} recorded action${actionCount === 1 ? "" : "s"} across ${session.games.length} game${session.games.length === 1 ? "" : "s"}.`,
        facts: [
          { label: "Opponent", value: session.opponentTeamId },
          { label: "Our team", value: session.ourTeamId },
          { label: "Format", value: session.format },
          { label: "Ruleset", value: `${session.rulesetId} (${session.mode}, scope ${session.restrictionsScope})` },
          { label: "Current game", value: `${session.currentGame} (${currentGame?.status ?? "not started"})` },
          { label: "State version", value: `${session.stateVersion}` },
        ],
        bullets: [],
        evidenceIds: [],
      },
      {
        heading: "Ranked recommendations",
        summary: `Top ${Math.min(3, recommendations.picks.length)} pick and ${Math.min(3, recommendations.bans.length)} ban candidates from the recommendation engine with transparent component scores.`,
        facts: [...recommendationFacts(recommendations.picks), ...recommendationFacts(recommendations.bans)],
        bullets: [...recommendationBullets(recommendations.picks), ...recommendationBullets(recommendations.bans)],
        evidenceIds: recommendationEvidenceIds([...recommendations.picks, ...recommendations.bans]),
      },
      {
        heading: "Alternative compositions",
        summary:
          recommendations.alternatives.length > 0
            ? `${recommendations.alternatives.length} alternative composition${recommendations.alternatives.length === 1 ? "" : "s"} evaluated.`
            : "No alternative compositions were returned for the current board state.",
        facts: [],
        bullets: recommendations.alternatives.slice(0, 2).map((alt, index) => {
          const missing = alt.missingRoles.length > 0 ? `missing roles: ${alt.missingRoles.join(", ")}` : "all roles covered";
          return `Alternative ${index + 1}: ${alt.championIds.join(", ")} · score ${alt.score === null ? "unavailable" : `${alt.score}/100`} · ${missing}.`;
        }),
        evidenceIds: [],
      },
      restrictionSection(restrictions),
    ],
    limitations: ["Recommendation scores are transparent draft-suitability heuristics, never predicted win rates."],
  });
}

export interface ScenarioSummaryInput {
  name: string;
  gameNumber: number;
  restrictionsJson: string;
  remainingPoolJson: string;
}

export function buildSeriesStrategyContent(input: {
  title: string;
  session: DraftSession;
  recommendations: DraftRecommendationsInput;
  restrictions: RestrictionRowInput[];
  scenarios: ScenarioSummaryInput[];
  provenance: ReportProvenance;
}): ReportContent {
  const { session, recommendations, restrictions, scenarios } = input;
  const scenarioBullets = scenarios.map((scenario) => {
    let remaining = "not recorded";
    let restricted = "not recorded";
    try {
      const pool = JSON.parse(scenario.remainingPoolJson) as unknown;
      if (Array.isArray(pool)) remaining = `${pool.length} champions`;
      else if (pool && typeof pool === "object") {
        remaining = Object.entries(pool as Record<string, unknown>)
          .map(([side, list]) => `${side}: ${Array.isArray(list) ? list.length : 0}`)
          .join(", ");
      }
      const limits = JSON.parse(scenario.restrictionsJson) as unknown;
      if (Array.isArray(limits)) restricted = `${limits.length} champion ids`;
      else if (limits && typeof limits === "object") {
        restricted = Object.entries(limits as Record<string, unknown>)
          .map(([side, list]) => `${side}: ${Array.isArray(list) ? list.length : 0}`)
          .join(", ");
      }
    } catch {
      /* keep explicit fallback labels */
    }
    return `${scenario.name} (Game ${scenario.gameNumber}): next-game restrictions ${restricted}; remaining pool ${remaining}.`;
  });
  return makeContent({
    type: "series-strategy",
    title: input.title,
    subject: { id: session.id, label: `vs ${session.opponentTeamId} · ${session.format}` },
    provenance: input.provenance,
    sections: [
      {
        heading: "Series overview",
        summary: `Series plan vs ${session.opponentTeamId} (${session.format}, ${session.mode} Fearless, scope ${session.restrictionsScope}) at game ${session.currentGame}.`,
        facts: [
          { label: "Format", value: session.format },
          { label: "Ruleset", value: session.rulesetId },
          { label: "Fearless mode", value: session.mode },
          { label: "Restriction scope", value: session.restrictionsScope },
          { label: "Current game", value: `${session.currentGame}` },
        ],
        bullets: [],
        evidenceIds: [],
      },
      restrictionSection(restrictions),
      {
        heading: "Scenario branches",
        summary:
          scenarios.length > 0
            ? `${scenarios.length} immutable scenario row${scenarios.length === 1 ? "" : "s"} recorded for this session.`
            : "No counterfactual branches recorded yet. Finalize a game and create a scenario branch in Series Lab.",
        facts: [],
        bullets: scenarioBullets,
        evidenceIds: [],
      },
      {
        heading: "Current recommendations",
        summary: `Live recommendation candidates for game ${session.currentGame}.`,
        facts: [...recommendationFacts(recommendations.picks), ...recommendationFacts(recommendations.bans)],
        bullets: [...recommendationBullets(recommendations.picks, 3), ...recommendationBullets(recommendations.bans, 3)],
        evidenceIds: recommendationEvidenceIds([...recommendations.picks, ...recommendations.bans]),
      },
    ],
    limitations: ["Scenario branches are legal-draft simulations, not predictions of match outcomes."],
  });
}

/* ------------------------------------------------------------------ self-scout + player */

export interface BuilderObjective {
  id: string;
  title: string;
  owner: string;
  status: string;
  target: string;
  dueDate: string | null;
}

export interface BuilderPlayer {
  id: string;
  playerKey: string;
  handle: string;
  role: Role;
  availability: string;
  champions: string[];
  objectives: BuilderObjective[];
}

export interface BuilderSelfScoutGame {
  id: string;
  date: string;
  source: string;
  opponent: string;
  result: string | null;
  notes: string;
  picks: { playerId: string; championId: string; role: Role; result: string }[];
}

export function buildSelfScoutContent(input: {
  title: string;
  players: BuilderPlayer[];
  games: BuilderSelfScoutGame[];
  provenance: ReportProvenance;
}): ReportContent {
  const { players, games } = input;
  const objectives = players.flatMap((player) => player.objectives.map((objective) => ({ ...objective, handle: player.handle })));
  const openObjectives = objectives.filter((objective) => objective.status !== "done").length;
  const bySource = games.reduce<Record<string, number>>((acc, game) => {
    acc[game.source] = (acc[game.source] ?? 0) + 1;
    return acc;
  }, {});
  const historyBullets = players.flatMap((player) => {
    const history = championHistory(games, player.playerKey);
    if (history.length === 0) return [`${player.handle}: no recorded games for player key ${player.playerKey}.`];
    const rate = winRate(history);
    return [
      `${player.handle}: ${history
        .map((row) => `${championName(row.championId)} ${row.games}g ${row.wins}W (${formatPct(row.games > 0 ? row.wins / row.games : null)})`)
        .join("; ")} · overall ${formatPct(rate)} over ${history.reduce((sum, row) => sum + row.games, 0)} recorded picks.`,
    ];
  });
  return makeContent({
    type: "self-scout",
    title: input.title,
    subject: { id: "self-scout", label: "Own team" },
    provenance: input.provenance,
    sections: [
      {
        heading: "Roster and objectives",
        summary: `${players.length} roster player${players.length === 1 ? "" : "s"}; ${objectives.length} objective${objectives.length === 1 ? "" : "s"} (${openObjectives} open).`,
        facts: players.map((player) => ({
          label: player.handle,
          value: `${player.role} · ${player.playerKey} · availability ${player.availability} · objectives ${player.objectives.filter((o) => o.status !== "done").length}/${player.objectives.length} open · champions ${player.champions.join(", ") || "not recorded"}`,
        })),
        bullets: objectives.map((objective) => `${objective.handle} — ${objective.title} (${objective.owner}, ${objective.status}${objective.target ? `, target ${objective.target}` : ""}${objective.dueDate ? `, due ${objective.dueDate}` : ""})`),
        evidenceIds: [],
      },
      {
        heading: "Recorded games",
        summary: `${games.length} recorded self-scout game${games.length === 1 ? "" : "s"} (${Object.entries(bySource).map(([source, count]) => `${source}: ${count}`).join(", ") || "none"}).`,
        facts: Object.entries(bySource).map(([source, count]) => ({ label: `Source ${source}`, value: `${count} games` })),
        bullets: games.map(
          (game) =>
            `${game.date} · ${game.source} · vs ${game.opponent || "unknown"} · ${game.result ?? "result not recorded"} · ${game.picks.length} pick${game.picks.length === 1 ? "" : "s"}`,
        ),
        evidenceIds: [],
      },
      {
        heading: "Player champion histories",
        summary: players.length > 0 ? "Computed from recorded self-scout games attributed by player key." : "No roster players recorded yet.",
        facts: [],
        bullets: historyBullets,
        evidenceIds: [],
      },
    ],
    limitations: ["Self-scout records are workspace-entered data; they are not official competition results unless entered with the official source label."],
  });
}

export function buildPlayerProfileContent(input: {
  title: string;
  player: BuilderPlayer;
  games: BuilderSelfScoutGame[];
  provenance: ReportProvenance;
}): ReportContent {
  const { player, games } = input;
  const history = championHistory(games, player.playerKey);
  const totalGames = history.reduce((sum, row) => sum + row.games, 0);
  const overall = winRate(history);
  return makeContent({
    type: "player-profile",
    title: input.title,
    subject: { id: player.playerKey, label: player.handle },
    provenance: input.provenance,
    sections: [
      {
        heading: "Player profile",
        summary: `${player.handle} (${player.playerKey}) — ${player.role}, availability ${player.availability}.`,
        facts: [
          { label: "Handle", value: player.handle },
          { label: "Role", value: player.role },
          { label: "Availability", value: player.availability },
          { label: "Champion pool", value: player.champions.join(", ") || "not recorded" },
          { label: "Objectives", value: `${player.objectives.filter((o) => o.status !== "done").length}/${player.objectives.length} open` },
        ],
        bullets: player.objectives.map((objective) => `${objective.title} (${objective.owner}, ${objective.status}${objective.target ? `, target ${objective.target}` : ""}${objective.dueDate ? `, due ${objective.dueDate}` : ""})`),
        evidenceIds: [],
      },
      {
        heading: "Champion history",
        summary:
          history.length > 0
            ? `${totalGames} recorded pick${totalGames === 1 ? "" : "s"} across ${history.length} champion${history.length === 1 ? "" : "s"}; overall win rate ${formatPct(overall)}.`
            : `No recorded self-scout games for ${player.handle} (${player.playerKey}).`,
        facts: history.map((row) => ({
          label: championName(row.championId),
          value: `${row.games} games · ${row.wins} wins (${formatPct(row.games > 0 ? row.wins / row.games : null)})${row.lastPlayed ? ` · last played ${row.lastPlayed}` : ""}`,
        })),
        bullets: [],
        evidenceIds: [],
      },
    ],
    limitations: ["Champion usage does not measure champion mastery; small samples remain provisional."],
  });
}

/* ------------------------------------------------------------------ post-match review */

export interface BuilderVodAnnotation {
  id: string;
  timestampMs: number;
  category: string;
  content: string;
  evidenceId: string | null;
}

export interface BuilderVodReview {
  id: string;
  title: string;
  videoRef: string;
  gameContext: string;
  status: string;
  createdAt: string;
}

export function buildPostMatchReviewContent(input: {
  title: string;
  review: BuilderVodReview;
  annotations: BuilderVodAnnotation[];
  evidence: EvidenceRecord[];
  provenance: ReportProvenance;
}): ReportContent {
  const { review, annotations, evidence } = input;
  return makeContent({
    type: "post-match-review",
    title: input.title,
    subject: { id: review.id, label: review.title },
    provenance: input.provenance,
    sections: [
      {
        heading: "Review summary",
        summary: `${review.title} with ${annotations.length} timestamped annotation${annotations.length === 1 ? "" : "s"}.`,
        facts: [
          { label: "Review title", value: review.title },
          { label: "Video reference", value: review.videoRef },
          { label: "Game context", value: review.gameContext || "not recorded" },
          { label: "Status", value: review.status },
          { label: "Annotations", value: `${annotations.length}` },
        ],
        bullets: [],
        evidenceIds: [],
      },
      {
        heading: "Timestamped annotations",
        summary: annotations.length > 0 ? "Annotations ordered by match timestamp." : "No annotations recorded for this review yet.",
        facts: [],
        bullets: annotations.map(
          (annotation) =>
            `${formatTimestamp(annotation.timestampMs)} · ${annotation.category} · ${annotation.content}${annotation.evidenceId ? ` (evidence ${annotation.evidenceId})` : ""}`,
        ),
        evidenceIds: [...new Set(annotations.map((annotation) => annotation.evidenceId).filter((id): id is string => Boolean(id)))],
      },
      {
        heading: "Linked evidence",
        summary: evidence.length > 0 ? `${evidence.length} verified evidence record${evidence.length === 1 ? "" : "s"} linked from annotations.` : "No annotations link a verified evidence record.",
        facts: evidence.map((record) => ({
          label: `${record.id} — ${record.metricDefinition}`,
          value: `${record.numerator}/${record.denominator}, n=${record.sampleCount}${ciText(record.confidenceLower !== null && record.confidenceUpper !== null ? { lower: record.confidenceLower, upper: record.confidenceUpper } : null)}`,
          evidenceId: record.id,
        })),
        bullets: evidence.flatMap((record) => record.limitations.map((limitation) => `${record.id}: ${limitation}`)),
        evidenceIds: evidence.map((record) => record.id),
      },
    ],
  });
}
