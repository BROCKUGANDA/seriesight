/**
 * Evidence-grounded AI Analyst — deterministic retrieval and synthesis over
 * verified workspace evidence records. No external model or network call is
 * made; answers cite exact evidence records or declare insufficient evidence.
 */
import type { EvidenceRecord, Insight, Team } from "@/domain/types";
import { ERRORS } from "@/domain/errors";
import { datasetTeams, ScoutingContext, buildInsights } from "@/domain/analytics/scouting-context";
import { registerLedgerRecords } from "@/services/evidence";

export interface AnalystCitation {
  evidenceId: string;
  insightTitle: string;
  teamName: string;
  sampleSize: number;
  patchContext: string;
  metricDefinition: string;
  numerator: number;
  denominator: number;
  confidenceLower: number | null;
  confidenceUpper: number | null;
  limitations: string[];
}

export interface AnalystAnswer {
  question: string;
  answer: string;
  insufficientEvidence: boolean;
  citations: AnalystCitation[];
}

// Static stopword list — membership lookup via Record<string, true>.
const STOPWORDS: Record<string, true> = {
  a: true, an: true, the: true, is: true, are: true, to: true, of: true, and: true, or: true, in: true,
  on: true, for: true, with: true, vs: true, against: true, should: true, why: true, which: true, what: true,
  how: true, do: true, does: true, can: true,
};

interface Candidate {
  evidence: EvidenceRecord;
  insight: Insight;
  team: Team;
  strongWords: Set<string>;
  weakWords: Set<string>;
}

function wordSet(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
}

function buildCandidates(teams: Team[]): Candidate[] {
  const candidates: Candidate[] = [];
  for (const team of teams) {
    const ctx = new ScoutingContext(team.id);
    const insights = buildInsights(ctx);
    registerLedgerRecords(ctx.ledger);
    for (const insight of insights) {
      const evidence = ctx.ledger.get(insight.evidenceId);
      if (!evidence) continue;
      evidence.insightId = insight.id;
      const strongText = [
        insight.title,
        insight.insightType.replace(/-/g, " "),
        insight.side,
        team.name,
        team.shortName,
        team.id,
      ].join(" ");
      const weakText = [
        insight.summary,
        insight.observation,
        insight.interpretation ?? "",
        insight.patchContext,
        evidence.metricDefinition,
      ].join(" ");
      candidates.push({
        evidence,
        insight,
        team,
        strongWords: wordSet(strongText),
        weakWords: wordSet(weakText),
      });
    }
  }
  // Deduplicate by evidence id, keeping the highest-sample candidate.
  const byEvidence = new Map<string, Candidate>();
  for (const candidate of candidates) {
    const existing = byEvidence.get(candidate.evidence.id);
    if (!existing || candidate.evidence.sampleCount > existing.evidence.sampleCount) {
      byEvidence.set(candidate.evidence.id, candidate);
    }
  }
  return [...byEvidence.values()];
}

function tokensFor(question: string): string[] {
  const raw = question.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return [...new Set(raw.filter((token) => token.length >= 2 && !STOPWORDS[token]))];
}

function formatPercent(value: number | null): string {
  if (value === null || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

function citationFor(candidate: Candidate): AnalystCitation {
  return {
    evidenceId: candidate.evidence.id,
    insightTitle: candidate.insight.title,
    teamName: candidate.team.name,
    sampleSize: candidate.evidence.sampleCount,
    patchContext: candidate.insight.patchContext,
    metricDefinition: candidate.evidence.metricDefinition,
    numerator: candidate.evidence.numerator,
    denominator: candidate.evidence.denominator,
    confidenceLower: candidate.evidence.confidenceLower,
    confidenceUpper: candidate.evidence.confidenceUpper,
    limitations: candidate.evidence.limitations,
  };
}

function sentenceFor(citation: AnalystCitation): string {
  const ci =
    citation.confidenceLower !== null && citation.confidenceUpper !== null
      ? `, Wilson 95% CI ${formatPercent(citation.confidenceLower)}–${formatPercent(citation.confidenceUpper)}`
      : "";
  const limitations = citation.limitations.length > 0 ? ` Limitations: ${citation.limitations.join("; ")}.` : "";
  return `${citation.insightTitle} (${citation.teamName}): ${citation.numerator}/${citation.denominator}${ci}, n=${citation.sampleSize}, patch context ${citation.patchContext} — ${citation.metricDefinition}. Evidence ${citation.evidenceId}.${limitations}`;
}

export async function answerEvidenceQuestion(question: string, teamId?: string): Promise<AnalystAnswer> {
  const trimmed = question.trim();
  if (trimmed.length < 2 || trimmed.length > 500) {
    throw ERRORS.validation("question must be between 2 and 500 characters.", { field: "question" });
  }
  const teams = datasetTeams();
  let scopedTeams: Team[] = teams;
  if (teamId) {
    const team = teams.find((entry) => entry.id === teamId);
    if (!team) throw ERRORS.unknownTeam(teamId);
    scopedTeams = [team];
  }
  const tokens = tokensFor(trimmed);
  const candidates = buildCandidates(scopedTeams);

  const scored = candidates
    .map((candidate, index) => {
      let score = 0;
      for (const token of tokens) {
        if (candidate.strongWords.has(token)) score += 3;
        if (candidate.weakWords.has(token)) score += 1;
      }
      if (score > 0 && candidate.evidence.sampleCount >= 10) score += 0.5;
      return { candidate, score, order: index };
    })
    .filter((entry) => entry.score > 0 && tokens.length > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.candidate.evidence.sampleCount - a.candidate.evidence.sampleCount ||
        a.candidate.evidence.id.localeCompare(b.candidate.evidence.id) ||
        a.order - b.order,
    )
    .slice(0, 5);

  if (scored.length === 0) {
    return {
      question: trimmed,
      answer: "No verified evidence record in this workspace supports an answer to that question.",
      insufficientEvidence: true,
      citations: [],
    };
  }

  const citations = scored.map((entry) => citationFor(entry.candidate));
  const answer = `Based on verified workspace evidence: ${citations.map(sentenceFor).join(" ")}`;
  return { question: trimmed, answer, insufficientEvidence: false, citations };
}
