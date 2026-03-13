import { describe, expect, it } from "vitest";

import {
  isFileQueryTab,
  isQueryTabDirty,
  makeFileQueryTab,
  makeQueryTab,
} from "../lib/query";

describe("makeQueryTab", () => {
  it("creates scratchpad tabs by default", () => {
    const tab = makeQueryTab(0);

    expect(tab.source).toEqual({ kind: "scratchpad" });
    expect(tab.savedQuery).toBeUndefined();
  });
});

describe("makeFileQueryTab", () => {
  it("creates file-backed tabs with saved content tracking", () => {
    const tab = makeFileQueryTab({
      path: "/tmp/query.sql",
      title: "query.sql",
      query: "select 1;",
    });

    expect(tab.source).toEqual({ kind: "file", path: "/tmp/query.sql" });
    expect(tab.savedQuery).toBe("select 1;");
    expect(isFileQueryTab(tab)).toBe(true);
  });
});

describe("isQueryTabDirty", () => {
  it("returns false for scratchpads", () => {
    expect(isQueryTabDirty(makeQueryTab(0))).toBe(false);
  });

  it("returns true when a file tab diverges from its saved contents", () => {
    const tab = makeFileQueryTab({
      path: "/tmp/query.sql",
      title: "query.sql",
      query: "select 1;",
    });

    expect(isQueryTabDirty({ ...tab, query: "select 2;" })).toBe(true);
  });
});
