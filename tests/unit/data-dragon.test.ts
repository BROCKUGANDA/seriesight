import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveStaticData } from "@/lib/providers/data-dragon";
import { staticDataCache } from "@/lib/cache";
import { CHAMPIONS } from "@/fixtures/champions";

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("Data Dragon metadata", () => {
  beforeEach(() => {
    staticDataCache.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    staticDataCache.clear();
  });

  it("fetches champion metadata and marks matched champions as datadragon", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(["15.24.1"]))
      .mockResolvedValueOnce(response({
        data: {
          Aatrox: { id: "Aatrox", key: "266", name: "Aatrox" },
          Gnar: { id: "Gnar", key: "150", name: "Gnar" },
        },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const snapshot = await resolveStaticData();

    expect(snapshot.source).toBe("datadragon");
    expect(snapshot.version).toBe("15.24.1");
    expect(snapshot.warnings).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const aatrox = snapshot.champions.find((champion) => champion.id === "aatrox");
    expect(aatrox).toMatchObject({ key: 266, canonicalName: "aatrox", displayName: "Aatrox", metadataSource: "datadragon" });
    const unmatched = snapshot.champions.find((champion) => champion.id === "orianna");
    expect(unmatched?.metadataSource).toBe("curated-fallback");
  });

  it("falls back to curated metadata when the champion payload fails", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(["15.24.1"]))
      .mockResolvedValueOnce(response({ error: "unavailable" }, 503));
    vi.stubGlobal("fetch", fetchMock);

    const snapshot = await resolveStaticData();

    expect(snapshot.source).toBe("curated-fallback");
    expect(snapshot.version).toBe("bundled-2026-11");
    expect(snapshot.warnings.some((warning) => /champion metadata unreachable/i.test(warning))).toBe(true);
    expect(snapshot.champions.every((champion) => champion.metadataSource === "curated-fallback")).toBe(true);
  });

  it("falls back when version discovery fails and warns on a patch mismatch", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("network down"));
    vi.stubGlobal("fetch", fetchMock);

    const snapshot = await resolveStaticData("14.1");

    expect(snapshot.source).toBe("curated-fallback");
    expect(snapshot.version).toBe("bundled-2026-11");
    expect(snapshot.warnings.some((warning) => /unreachable/i.test(warning))).toBe(true);
    expect(snapshot.champions).toHaveLength(CHAMPIONS.length);
  });

  it("selects historical metadata for a matching match patch", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(["16.1.1", "15.24.1"]))
      .mockResolvedValueOnce(response({ data: { Aatrox: { id: "Aatrox", key: "266", name: "Aatrox" } } }));
    vi.stubGlobal("fetch", fetchMock);

    const snapshot = await resolveStaticData("15.24");

    expect(snapshot.source).toBe("datadragon");
    expect(snapshot.version).toBe("15.24.1");
    expect(fetchMock.mock.calls[1]?.[0]).toContain("/cdn/15.24.1/");
    expect(snapshot.warnings.some((warning) => /predates static-data version/i.test(warning))).toBe(false);
  });

  it("reports a patch mismatch only when Data Dragon metadata was loaded", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(["15.24.1"]))
      .mockResolvedValueOnce(response({ data: { Aatrox: { id: "Aatrox", key: "266", name: "Aatrox" } } }));
    vi.stubGlobal("fetch", fetchMock);

    const snapshot = await resolveStaticData("14.1");

    expect(snapshot.source).toBe("datadragon");
    expect(snapshot.warnings.some((warning) => /predates static-data version/i.test(warning))).toBe(true);
  });
});
