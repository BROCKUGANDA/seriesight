/**
 * Strategic Sequence Discovery (PRD §6.5). Finds recurring ordered event
 * patterns above a minimum observation threshold. Correlation only — never
 * implies causation.
 */
export interface MacroEvent {
  gameId: string;
  type: string;
  at: number; // ms from game start
}

export interface SequenceMatch {
  pattern: string[];
  occurrences: number;
  gameIds: string[];
}

/** Documented candidate event patterns (correlation only — never causation). */
export const STANDARD_PATTERNS: string[][] = [
  ["kill", "turret"],
  ["dragon", "baron"],
  ["kill", "dragon"],
  ["herald", "turret"],
  ["dragon", "dragon"],
  ["baron", "turret"],
];

export function findSequences(events: MacroEvent[], pattern: string[], minOccurrences = 2): SequenceMatch {
  const byGame = new Map<string, MacroEvent[]>();
  for (const e of events) {
    const arr = byGame.get(e.gameId) ?? [];
    arr.push(e);
    byGame.set(e.gameId, arr);
  }
  const gameIds: string[] = [];
  for (const [gameId, evs] of byGame) {
    evs.sort((a, b) => a.at - b.at);
    const types = evs.map((e) => e.type);
    // find pattern as a contiguous subsequence
    outer: for (let i = 0; i + pattern.length <= types.length; i++) {
      for (let j = 0; j < pattern.length; j++) {
        if (types[i + j] !== pattern[j]) continue outer;
      }
      gameIds.push(gameId);
      break;
    }
  }
  return { pattern, occurrences: gameIds.length, gameIds };
}

export function topSequences(events: MacroEvent[], patterns: string[][], minOccurrences = 2): SequenceMatch[] {
  return patterns
    .map((p) => findSequences(events, p, minOccurrences))
    .filter((m) => m.occurrences >= minOccurrences)
    .sort((a, b) => b.occurrences - a.occurrences);
}
