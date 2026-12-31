import { afterEach, describe, expect, it } from "vitest";
import { cachedQuery, clearQueryCache, invalidateTool, peekQuery, queryKey } from "./queryCache.ts";

afterEach(() => {
  clearQueryCache();
});

describe("query cache", () => {
  it("dedupes in-flight loads and keeps pages apart", async () => {
    let loads = 0;
    const load = async () => {
      loads += 1;
      return { total: loads };
    };
    const [a, b] = await Promise.all([
      cachedQuery("list_properties", { office_id: "of1", limit: 20, offset: 0 }, load),
      cachedQuery("list_properties", { limit: 20, offset: 0, office_id: "of1" }, load),
    ]);
    expect(a).toEqual(b);
    expect(loads).toBe(1);
    await cachedQuery("list_properties", { office_id: "of1", limit: 20, offset: 20 }, load);
    expect(loads).toBe(2);
    expect(queryKey("list_properties", { offset: 0 })).not.toBe(queryKey("list_properties", { offset: 20 }));
  });

  it("drops every page of a tool after a mutation", async () => {
    await cachedQuery("list_sops", { offset: 0 }, async () => ({ offset: 0 }));
    invalidateTool("list_sops");
    expect(peekQuery("list_sops", { offset: 0 })).toBeUndefined();
  });
});
