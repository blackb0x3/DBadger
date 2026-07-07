import { describe, expect, it } from "vitest";

import {
  collectCategoryIds,
  filterSettingsTree,
  findSettingsNode,
  findSettingsNodePath,
  SETTINGS_TREE,
  type SettingsChoiceFieldDefinition,
} from "../lib/settingsSchema";

describe("settings schema", () => {
  it("uses compact top-level pages", () => {
    expect(findSettingsNode(SETTINGS_TREE, "workspace.behavior")?.kind).toBe("page");
    expect(findSettingsNode(SETTINGS_TREE, "editor.display")?.kind).toBe("page");
    expect(findSettingsNode(SETTINGS_TREE, "local-data.privacy")?.kind).toBe("page");
    expect(collectCategoryIds(SETTINGS_TREE)).toEqual([]);
  });

  it("returns the path to a page", () => {
    expect(findSettingsNodePath(SETTINGS_TREE, "layout.windows")).toEqual([
      "layout.windows",
    ]);
  });

  it("uses a numeric field for row limit", () => {
    const execution = findSettingsNode(SETTINGS_TREE, "results.execution");
    expect(execution?.kind).toBe("page");

    if (!execution || execution.kind !== "page") {
      throw new Error("Expected execution page");
    }

    expect(
      execution.sections
        .flatMap((section) => section.fields)
        .find((field) => field.id === "results.execution.row-limit")?.kind,
    ).toBe("number");
  });

  it("defines default output format choices for Neo4j", () => {
    const display = findSettingsNode(SETTINGS_TREE, "results.display");
    expect(display?.kind).toBe("page");

    if (!display || display.kind !== "page") {
      throw new Error("Expected results display page");
    }

    const neo4jField = display.sections
      .flatMap((section) => section.fields)
      .find((field) => field.id === "results.output.neo4j");

    expect(neo4jField?.kind).toBe("choice");

    if (!neo4jField || neo4jField.kind !== "choice") {
      throw new Error("Expected Neo4j output format choice field");
    }

    expect(neo4jField.path).toBe("results.defaultOutputFormats.neo4j");
    expect(neo4jField.options.map((option) => option.value)).toEqual([
      "table",
      "json",
      "graph",
    ]);
  });

  it("orders default output format choices consistently by supported format", () => {
    const display = findSettingsNode(SETTINGS_TREE, "results.display");
    expect(display?.kind).toBe("page");

    if (!display || display.kind !== "page") {
      throw new Error("Expected results display page");
    }

    const outputFields = display.sections
      .flatMap((section) => section.fields)
      .filter(
        (field): field is SettingsChoiceFieldDefinition =>
          field.kind === "choice" && field.id.startsWith("results.output."),
      );

    expect(
      Object.fromEntries(
        outputFields.map((field) => [
          field.id,
          field.options.map((option) => option.value),
        ]),
      ),
    ).toEqual({
      "results.output.postgresql": ["table", "json"],
      "results.output.sqlite": ["table", "json"],
      "results.output.mysql": ["table", "json"],
      "results.output.azuresql": ["table", "json"],
      "results.output.mongodb": ["table", "json"],
      "results.output.neo4j": ["table", "json", "graph"],
    });
  });

  it("filters the tree by field text", () => {
    const filtered = filterSettingsTree(SETTINGS_TREE, "Maximum rows");
    expect(filtered.map((node) => node.id)).toEqual([
      "results.execution",
      "local-data.privacy",
    ]);
  });

  it("exposes split session restore and new-tab connection settings", () => {
    const workspace = findSettingsNode(SETTINGS_TREE, "workspace.behavior");
    expect(workspace?.kind).toBe("page");

    if (!workspace || workspace.kind !== "page") {
      throw new Error("Expected workspace page");
    }

    const fieldPaths = workspace.sections
      .flatMap((section) => section.fields)
      .filter((field) => "path" in field)
      .map((field) => field.path);

    expect(fieldPaths).toContain("workspace.restoreProjectOnLaunch");
    expect(fieldPaths).toContain("workspace.restoreScratchpadOnLaunch");
    expect(fieldPaths).toContain("workspace.defaultNewTabConnectionMode");
    expect(JSON.stringify(SETTINGS_TREE)).not.toContain(
      "workspace.restoreSessionOnLaunch",
    );
  });

  it("defines appearance selectors as dropdown-backed choice fields", () => {
    const appearance = findSettingsNode(SETTINGS_TREE, "appearance.theme");
    expect(appearance?.kind).toBe("page");

    if (!appearance || appearance.kind !== "page") {
      throw new Error("Expected appearance settings page");
    }

    const fields = appearance.sections.flatMap((section) => section.fields);
    const appSchemeField = fields[0];
    const editorSchemeField = fields[1];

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
  });

  it("defines tool-window defaults as a table field", () => {
    const layout = findSettingsNode(SETTINGS_TREE, "layout.windows");
    expect(layout?.kind).toBe("page");

    if (!layout || layout.kind !== "page") {
      throw new Error("Expected layout page");
    }

    const tableField = layout.sections
      .flatMap((section) => section.fields)
      .find((field) => field.kind === "toolWindowDefaults");

    expect(tableField?.kind).toBe("toolWindowDefaults");
  });

  it("defines diagnostics logging under advanced and search terms", () => {
    const advanced = findSettingsNode(SETTINGS_TREE, "advanced");
    expect(advanced?.kind).toBe("page");

    if (!advanced || advanced.kind !== "page") {
      throw new Error("Expected advanced page");
    }

    const debugField = advanced.sections
      .flatMap((section) => section.fields)
      .find((field) => "path" in field && field.path === "diagnostics.debugConsoleLogging");

    expect(debugField?.kind).toBe("switch");
    expect(filterSettingsTree(SETTINGS_TREE, "debug console logs").map((node) => node.id)).toEqual([
      "advanced",
    ]);
  });
});
