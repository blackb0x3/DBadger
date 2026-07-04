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
    expect(findSettingsNodePath(SETTINGS_TREE, "layout.tool-windows.defaults")).toEqual([
      "layout",
      "layout.tool-windows",
      "layout.tool-windows.defaults",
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

  it("defines default output format choices for Neo4j", () => {
    const defaults = findSettingsNode(SETTINGS_TREE, "results.output-format.defaults");
    expect(defaults?.kind).toBe("page");

    if (!defaults || defaults.kind !== "page") {
      throw new Error("Expected default output formats page");
    }

    const neo4jField = defaults.sections[1]?.fields[1];
    expect(neo4jField?.kind).toBe("choice");

    if (!neo4jField || neo4jField.kind !== "choice") {
      throw new Error("Expected Neo4j output format choice field");
    }

    expect(neo4jField.path).toBe("results.defaultOutputFormats.neo4j");
    expect(neo4jField.options.map((option) => option.value)).toEqual([
      "graph",
      "json",
      "table",
    ]);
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
    expect(collectCategoryIds(SETTINGS_TREE)).toContain("layout.editor-results");
    expect(collectCategoryIds(SETTINGS_TREE)).toContain("workspace.safety");
  });

  it("defines split session restore choices", () => {
    const sessionRestore = findSettingsNode(SETTINGS_TREE, "workspace.session.restore");
    expect(sessionRestore?.kind).toBe("page");

    if (!sessionRestore || sessionRestore.kind !== "page") {
      throw new Error("Expected session restore page");
    }

    expect(sessionRestore.sections[0]?.fields.map((field) => field.path)).toEqual([
      "workspace.restoreProjectOnLaunch",
      "workspace.restoreScratchpadOnLaunch",
    ]);
  });

  it("does not expose the legacy new-tab connection mode field", () => {
    expect(JSON.stringify(SETTINGS_TREE)).not.toContain(
      "workspace.defaultNewTabConnectionMode",
    );
  });

  it("defines appearance selectors as dropdown-backed choice fields", () => {
    const appearance = findSettingsNode(
      SETTINGS_TREE,
      "appearance.color-schemes.selection",
    );
    expect(appearance?.kind).toBe("page");

    if (!appearance || appearance.kind !== "page") {
      throw new Error("Expected appearance settings page");
    }

    const appSchemeField = appearance.sections[0]?.fields[0];
    const editorSchemeField = appearance.sections[1]?.fields[0];

    expect(appSchemeField?.kind).toBe("choice");
    expect(editorSchemeField?.kind).toBe("choice");

    if (
      !appSchemeField ||
      appSchemeField.kind !== "choice" ||
      !editorSchemeField ||
      editorSchemeField.kind !== "choice"
    ) {
      throw new Error("Expected appearance choice fields");
    }

    expect(appSchemeField.control).toBe("select");
    expect(editorSchemeField.control).toBe("select");
    expect(appSchemeField.path).toBe("appearance.appColorScheme");
    expect(editorSchemeField.path).toBe("appearance.editorColorScheme");
    expect(appSchemeField.options.map((option) => option.value)).toContain(
      "visual-studio-dark",
    );
    expect(editorSchemeField.options.map((option) => option.value)).toContain(
      "jetbrains-darcula",
    );
  });

  it("defines diagnostics logging settings and search terms", () => {
    const diagnostics = findSettingsNode(SETTINGS_TREE, "diagnostics.logging");
    expect(diagnostics?.kind).toBe("page");

    if (!diagnostics || diagnostics.kind !== "page") {
      throw new Error("Expected diagnostics logging page");
    }

    const debugField = diagnostics.sections[0]?.fields[0];
    expect(debugField?.kind).toBe("choice");

    if (!debugField || debugField.kind !== "choice") {
      throw new Error("Expected debug logging choice field");
    }

    expect(debugField.path).toBe("diagnostics.debugConsoleLogging");
    expect(debugField.options.map((option) => option.value)).toEqual([false, true]);

    const filtered = filterSettingsTree(SETTINGS_TREE, "debug console logs");
    expect(JSON.stringify(filtered)).toContain("diagnostics.logging");
  });
});
