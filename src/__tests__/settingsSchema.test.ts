import { describe, expect, it } from "vitest";

import {
  collectCategoryIds,
  filterSettingsTree,
  findSettingsNode,
  findSettingsNodePath,
  SETTINGS_TREE,
} from "../lib/settingsSchema";

describe("settings schema", () => {
  it("contains nested categories before leaf pages", () => {
    const workspace = findSettingsNode(SETTINGS_TREE, "workspace");
    expect(workspace?.kind).toBe("category");

    const tabs = findSettingsNode(SETTINGS_TREE, "workspace.tabs");
    expect(tabs?.kind).toBe("category");

    const switching = findSettingsNode(
      SETTINGS_TREE,
      "workspace.tabs.switching",
    );
    expect(switching?.kind).toBe("page");
  });

  it("returns the full path to a nested page", () => {
    expect(findSettingsNodePath(SETTINGS_TREE, "results.execution.row-limit")).toEqual([
      "results",
      "results.execution",
      "results.execution.row-limit",
    ]);
  });

  it("uses a numeric field for row limit", () => {
    const rowLimit = findSettingsNode(SETTINGS_TREE, "results.execution.row-limit");
    expect(rowLimit?.kind).toBe("page");

    if (!rowLimit || rowLimit.kind !== "page") {
      throw new Error("Expected row limit page");
    }

    expect(rowLimit.sections[0]?.fields[0]?.kind).toBe("number");
  });

  it("filters the tree while preserving matching ancestors", () => {
    const filtered = filterSettingsTree(SETTINGS_TREE, "maximum rows");
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.id).toBe("results");
    expect(filtered[0]?.kind).toBe("category");

    const resultsCategory = filtered[0];
    if (!resultsCategory || resultsCategory.kind !== "category") {
      throw new Error("Expected filtered results category");
    }

    expect(resultsCategory.children).toHaveLength(1);
    expect(resultsCategory.children[0]?.id).toBe("results.execution");
    expect(resultsCategory.children[0]?.kind).toBe("category");
  });

  it("collects category ids across the entire tree", () => {
    expect(collectCategoryIds(SETTINGS_TREE)).toContain("layout.navigator");
  });
});
