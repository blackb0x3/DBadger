import { describe, expect, it } from "vitest";

import type { QueryTab } from "../types";
import {
  getLastViewedCycleTabIds,
  modulo,
  recordTabVisit,
  resolveTabIdAfterClose,
  resolveNextTabId,
  upsertConnection,
} from "../lib/tabs";
import type { ConnectionConfig } from "../types";

function tab(id: string): QueryTab {
  return {
    id,
    title: `Tab ${id}`,
    query: "",
    source: { kind: "scratchpad" },
  };
}

function connection(id: string): ConnectionConfig {
  return {
    id,
    name: `Conn ${id}`,
    kind: "postgresql",
    host: "localhost",
    port: 5432,
    database: "test",
    username: "user",
    password: "pass",
    ssl: false,
  };
}

describe("upsertConnection", () => {
  it("appends a new connection", () => {
    const existing = [connection("a")];
    const result = upsertConnection(existing, connection("b"));
    expect(result).toHaveLength(2);
    expect(result[1]?.id).toBe("b");
  });

  it("replaces an existing connection by id", () => {
    const original = connection("a");
    const updated = { ...original, name: "Updated" };
    const result = upsertConnection([original], updated);
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe("Updated");
  });

  it("does not mutate the input array", () => {
    const existing = [connection("a")];
    upsertConnection(existing, connection("b"));
    expect(existing).toHaveLength(1);
  });
});

describe("recordTabVisit", () => {
  it("places the visited tab at the front", () => {
    expect(recordTabVisit(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
  });

  it("adds a new tab to the front", () => {
    expect(recordTabVisit(["a"], "b")).toEqual(["b", "a"]);
  });

  it("handles empty history", () => {
    expect(recordTabVisit([], "x")).toEqual(["x"]);
  });

  it("deduplicates the visited tab", () => {
    expect(recordTabVisit(["a", "b", "a"], "a")).toEqual(["a", "b"]);
  });
});

describe("getLastViewedCycleTabIds", () => {
  it("returns empty when no tabs exist", () => {
    expect(getLastViewedCycleTabIds([], undefined, [])).toEqual([]);
  });

  it("returns tabs ordered by history with current tab last", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    const result = getLastViewedCycleTabIds(tabs, "a", ["b", "c", "a"]);
    expect(result).toEqual(["b", "c", "a"]);
  });

  it("excludes tabs no longer in the tab list", () => {
    const tabs = [tab("a"), tab("b")];
    const result = getLastViewedCycleTabIds(tabs, "a", ["c", "b", "a"]);
    expect(result).toEqual(["b", "a"]);
  });

  it("falls back to first tab when activeTabId is undefined", () => {
    const tabs = [tab("a"), tab("b")];
    const result = getLastViewedCycleTabIds(tabs, undefined, ["b", "a"]);
    expect(result).toEqual(["b", "a"]);
  });
});

describe("resolveNextTabId", () => {
  it("returns undefined when fewer than 2 tabs", () => {
    expect(resolveNextTabId([tab("a")], "a", "cycle", [], "forward")).toBeUndefined();
  });

  it("cycles forward", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(resolveNextTabId(tabs, "a", "cycle", [], "forward")).toBe("b");
  });

  it("cycles backward", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(resolveNextTabId(tabs, "a", "cycle", [], "backward")).toBe("c");
  });

  it("wraps around forward", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(resolveNextTabId(tabs, "c", "cycle", [], "forward")).toBe("a");
  });

  it("resolves lastViewed from history", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(resolveNextTabId(tabs, "a", "lastViewed", ["c", "b", "a"], "forward")).toBe("c");
  });

  it("resolves lastViewed ignoring direction (always picks most recent)", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(resolveNextTabId(tabs, "a", "lastViewed", ["c", "b", "a"], "backward")).toBe("c");
  });

  it("lastViewed falls back to first non-active tab when history is empty", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(resolveNextTabId(tabs, "a", "lastViewed", [], "forward")).toBe("b");
  });

  it("lastViewed skips tabs no longer in the list", () => {
    const tabs = [tab("a"), tab("c")];
    expect(resolveNextTabId(tabs, "a", "lastViewed", ["b", "c"], "forward")).toBe("c");
  });

  it("falls back when activeTabId is not in tabs", () => {
    const tabs = [tab("a"), tab("b")];
    expect(resolveNextTabId(tabs, "missing", "cycle", [], "forward")).toBe("a");
  });
});

describe("resolveTabIdAfterClose", () => {
  it("returns undefined when closing the only tab", () => {
    expect(resolveTabIdAfterClose([tab("a")], "a")).toBeUndefined();
  });

  it("activates the tab that shifts into the closed tab index", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(resolveTabIdAfterClose(tabs, "b")).toBe("c");
  });

  it("activates the next tab when closing the first tab", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(resolveTabIdAfterClose(tabs, "a")).toBe("b");
  });

  it("falls back to the previous tab when closing the last tab", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(resolveTabIdAfterClose(tabs, "c")).toBe("b");
  });

  it("falls back to the first tab when the closing tab is missing", () => {
    const tabs = [tab("a"), tab("b")];
    expect(resolveTabIdAfterClose(tabs, "missing")).toBe("a");
  });
});

describe("modulo", () => {
  it("handles positive values", () => {
    expect(modulo(5, 3)).toBe(2);
  });

  it("handles negative values", () => {
    expect(modulo(-1, 3)).toBe(2);
  });

  it("handles zero", () => {
    expect(modulo(0, 5)).toBe(0);
  });

  it("wraps at boundary", () => {
    expect(modulo(3, 3)).toBe(0);
  });
});
