import { describe, it, expect, beforeEach, vi } from "vitest";
import { TtlCache } from "@/lib/cache";

describe("TtlCache", () => {
  let cache: TtlCache<number>;

  beforeEach(() => {
    cache = new TtlCache<number>({ capacity: 3, defaultTtlMs: 1000 });
  });

  it("stores and retrieves a value", () => {
    cache.set("a", 42);
    expect(cache.get("a")).toBe(42);
  });

  it("returns undefined for missing keys", () => {
    expect(cache.get("nope")).toBeUndefined();
  });

  it("expires entries after TTL", () => {
    vi.useFakeTimers();
    cache.set("a", 42, 100);
    vi.advanceTimersByTime(150);
    expect(cache.get("a")).toBeUndefined();
    vi.useRealTimers();
  });

  it("evicts least-recently-used when capacity exceeded", () => {
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);
    // touch a so b becomes LRU
    cache.get("a");
    cache.set("d", 4);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);
    expect(cache.get("c")).toBe(3);
    expect(cache.get("d")).toBe(4);
  });

  it("delete and clear work", () => {
    cache.set("a", 1);
    expect(cache.delete("a")).toBe(true);
    expect(cache.get("a")).toBeUndefined();
    cache.set("b", 2);
    cache.clear();
    expect(cache.size()).toBe(0);
  });

  it("has() reflects live entries", () => {
    cache.set("a", 1);
    expect(cache.has("a")).toBe(true);
    expect(cache.has("missing")).toBe(false);
  });
});
