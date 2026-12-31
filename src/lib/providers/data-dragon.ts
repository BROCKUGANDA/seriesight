/**
 * Data Dragon static-data adapter (PRD G5).
 *
 * Strategy: attempt version discovery from the live static-data service; on any
 * failure fall back to the bundled snapshot (champion catalogue in
 * src/fixtures/champions.ts) so the app always works offline. The data layer
 * distinguishes current metadata version vs match patch and warns on mismatch.
 */
import type { Champion } from "@/domain/types";
import { CHAMPIONS } from "@/fixtures/champions";
import { staticDataCache } from "@/lib/cache";

export const DATA_DRAGON_BASE = "https://ddragon.leagueoflegends.com";
export const STATIC_DATA_TIMEOUT_MS = 6_000;

export interface StaticDataSnapshot {
  /** Live Data Dragon version when reachable; bundled fallback version otherwise. */
  version: string;
  source: "datadragon" | "curated-fallback";
  champions: Champion[];
  fetchedAt: string;
  warnings: string[];
}

const FALLBACK_VERSION = "bundled-2026-11";

const CACHE_KEY = "datadragon:snapshot";

interface DataDragonChampion {
  id: string;
  key: string;
  name: string;
}

async function fetchJson<T>(url: string, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Data Dragon responded ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDataDragonChampions(version: string): Promise<Map<string, DataDragonChampion>> {
  const payload = await fetchJson<{ data?: Record<string, Partial<DataDragonChampion>> }>(
    `${DATA_DRAGON_BASE}/cdn/${version}/data/en_US/champion.json`,
    STATIC_DATA_TIMEOUT_MS,
  );
  if (!payload || typeof payload !== "object" || !payload.data || typeof payload.data !== "object") {
    throw new Error("Data Dragon champion payload is malformed.");
  }
  const entries = new Map<string, DataDragonChampion>();
  for (const raw of Object.values(payload.data)) {
    if (!raw || typeof raw.id !== "string" || typeof raw.key !== "string" || typeof raw.name !== "string") {
      throw new Error("Data Dragon champion entry is malformed.");
    }
    if (!raw.id.trim() || !raw.key.trim() || !raw.name.trim()) {
      throw new Error("Data Dragon champion entry is incomplete.");
    }
    entries.set(raw.id.toLowerCase(), { id: raw.id, key: raw.key, name: raw.name });
  }
  if (entries.size === 0) throw new Error("Data Dragon returned no champions.");
  return entries;
}

function mergeDataDragonMetadata(base: Champion[], entries: Map<string, DataDragonChampion>): Champion[] {
  // Normalize by Riot numeric key when the display name/id casing differs, with
  // lowercased id as the primary lookup.
  const byKey = new Map<string, DataDragonChampion>();
  for (const entry of entries.values()) byKey.set(entry.key, entry);
  return base.map((champion) => {
    const entry = entries.get(champion.id.toLowerCase()) ?? byKey.get(String(champion.key));
    if (!entry) return champion;
    return {
      ...champion,
      key: Number(entry.key) || champion.key,
      canonicalName: entry.id.toLowerCase(),
      displayName: entry.name,
      metadataSource: "datadragon" as const,
    };
  });
}

/**
 * Resolve the static-data snapshot for an optional match patch.
 * - version discovery: /api/versions.json
 * - champion metadata: /cdn/<version>/data/en_US/champion.json
 * - patch mismatch is reported, not silently accepted.
 */
export async function resolveStaticData(matchPatch?: string, forceRefresh = false): Promise<StaticDataSnapshot> {
  const cacheKey = `${CACHE_KEY}:${matchPatch ?? "latest"}`;
  if (!forceRefresh) {
    const cached = staticDataCache.get(cacheKey) as StaticDataSnapshot | undefined;
    if (cached) return withMatchWarning(cached, matchPatch);
  }
  const warnings: string[] = [];
  let version = FALLBACK_VERSION;
  let source: StaticDataSnapshot["source"] = "curated-fallback";
  let champions = CHAMPIONS;
  try {
    const versions = await fetchJson<string[]>(`${DATA_DRAGON_BASE}/api/versions.json`, STATIC_DATA_TIMEOUT_MS);
    if (Array.isArray(versions) && versions.length > 0) {
      // Prefer the patch explicitly requested by the match; fall back to the
      // latest available metadata and warn when the major line differs.
      const discoveredVersion = matchPatch
        ? versions.find((v) => v === matchPatch || v.startsWith(`${matchPatch}.`) || v.startsWith(`${matchPatch.split(".")[0]}.`)) ?? versions[0]
        : versions[0];
      const versionCacheKey = `datadragon:champions:${discoveredVersion}`;
      try {
        const cachedEntries = staticDataCache.get(versionCacheKey) as Map<string, DataDragonChampion> | undefined;
        const entries = cachedEntries ?? (await fetchDataDragonChampions(discoveredVersion));
        if (!cachedEntries) staticDataCache.set(versionCacheKey, entries, 60 * 60_000);
        champions = mergeDataDragonMetadata(CHAMPIONS, entries);
        version = discoveredVersion;
        source = "datadragon";
      } catch (err) {
        warnings.push(
          `Data Dragon champion metadata unreachable (${err instanceof Error ? err.message : "unknown"}); using bundled champion metadata. Champion identity remains accurate; no artwork is redistributed.`,
        );
      }
    } else {
      warnings.push("Data Dragon versions.json returned no versions; using bundled champion metadata.");
    }
  } catch (err) {
    warnings.push(
      `Data Dragon unreachable (${err instanceof Error ? err.message : "unknown"}); using bundled champion metadata. Champion identity remains accurate; no artwork is redistributed.`,
    );
  }
  const snapshot: StaticDataSnapshot = {
    version,
    source,
    champions,
    fetchedAt: new Date().toISOString(),
    warnings,
  };
  staticDataCache.set(cacheKey, snapshot);
  return withMatchWarning(snapshot, matchPatch);
}

function withMatchWarning(snapshot: StaticDataSnapshot, matchPatch?: string): StaticDataSnapshot {
  if (!matchPatch) return snapshot;
  if (snapshot.source === "datadragon" && !matchPatch.startsWith(snapshot.version.split(".")[0])) {
    return {
      ...snapshot,
      warnings: [
        ...snapshot.warnings,
        `Match patch ${matchPatch} predates static-data version ${snapshot.version}; historical metadata may differ.`,
      ],
    };
  }
  return snapshot;
}

export function bundledChampions(): Champion[] {
  return CHAMPIONS;
}
