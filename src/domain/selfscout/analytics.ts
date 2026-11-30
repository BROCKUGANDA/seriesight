/**
 * Self-Scout analytics (PRD §10). Deterministic calculations over own-team
 * data: champion histories, role profiles, composition history, trend slopes.
 * Pure functions — never mutate source data.
 */
import type { Role } from "@/domain/types";
import { getChampion } from "@/fixtures/champions";

export interface ChampionHistory {
  championId: string;
  games: number;
  wins: number;
  lastPlayed?: string;
  roles: Record<Role, number>;
}

export interface PlayerProfile {
  playerId: string;
  handle: string;
  role: Role;
  games: number;
  championHistory: ChampionHistory[];
  topChampions: string[];
}

export interface RoleProfile {
  role: Role;
  players: string[];
  championsUsed: string[];
  games: number;
}

export interface CompositionRecord {
  id: string;
  date: string;
  champions: string[];
  result: "win" | "loss";
}

export interface TrendPoint {
  date: string;
  value: number;
}

export function championHistory(
  games: { id: string; date: string; picks: { playerId: string; championId: string; role: Role; result: string }[] }[],
  playerId: string,
): ChampionHistory[] {
  const byChamp = new Map<string, { games: number; wins: number; lastPlayed?: string; roles: Record<Role, number> }>();
  for (const g of games) {
    for (const p of g.picks) {
      if (p.playerId !== playerId) continue;
      const c = byChamp.get(p.championId) ?? { games: 0, wins: 0, roles: { TOP: 0, JUNGLE: 0, MID: 0, BOT: 0, SUPPORT: 0 } };
      c.games += 1;
      if (p.result === "win") c.wins += 1;
      c.lastPlayed = g.date;
      c.roles[p.role] = (c.roles[p.role] ?? 0) + 1;
      byChamp.set(p.championId, c);
    }
  }
  return [...byChamp.entries()].map(([championId, v]) => ({
    championId,
    games: v.games,
    wins: v.wins,
    lastPlayed: v.lastPlayed,
    roles: v.roles,
  }));
}

export function winRate(history: ChampionHistory[]): number {
  const games = history.reduce((s, h) => s + h.games, 0);
  const wins = history.reduce((s, h) => s + h.wins, 0);
  return games === 0 ? 0 : wins / games;
}

export function roleProfile(role: Role, players: { playerId: string; championsUsed: string[] }[]): RoleProfile {
  return {
    role,
    players: players.map((p) => p.playerId),
    championsUsed: [...new Set(players.flatMap((p) => p.championsUsed))],
    games: players.reduce((s, p) => s + p.championsUsed.length, 0),
  };
}

export function trendSlope(points: TrendPoint[]): number {
  if (points.length < 2) return 0;
  const n = points.length;
  const xs = points.map((_, i) => i);
  const xMean = xs.reduce((a, b) => a + b, 0) / n;
  const yMean = points.reduce((a, b) => a + b.value, 0) / n;
  const num = xs.reduce((acc, x, i) => acc + (x - xMean) * (points[i].value - yMean), 0);
  const den = xs.reduce((acc, x) => acc + (x - xMean) ** 2, 0);
  return den === 0 ? 0 : num / den;
}

export function championName(championId: string): string {
  return getChampion(championId)?.displayName ?? championId;
}
