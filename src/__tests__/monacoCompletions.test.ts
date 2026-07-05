import { describe, expect, it } from "vitest";

import type { CompletionEntity } from "../lib/completions";
import {
  buildMonacoThemeData,
  filterCypherCompletionEntities,
  filterSqlCompletionEntities,
  getQualifiedCompletionParent,
} from "../lib/monaco";
import { APP_THEME_ATTRIBUTE } from "../lib/appearance";

function entity(
  label: string,
  kind: CompletionEntity["kind"],
  parentLabel?: string,
): CompletionEntity {
  return {
    label,
    kind,
    detail: kind,
    path: parentLabel ? [parentLabel, label] : [label],
    parentLabel,
  };
}

describe("Monaco completion helpers", () => {
  it("builds Monaco theme data from CSS color tokens", () => {
    const theme = buildMonacoThemeData("visual-studio-light", (token) => {
      const tokens: Record<string, string> = {
        "--db-editor-bg": "#ffffff",
        "--db-editor-line-highlight-bg": "#f5f5f5",
        "--db-editor-selection-bg": "#add6ff",
        "--db-editor-inactive-selection-bg": "#e5ebf1",
        "--db-editor-cursor": "#000000",
        "--db-editor-indent-guide": "#d0d0d0",
        "--db-editor-indent-guide-active": "#9f9f9f",
        "--db-editor-keyword": "#0000ff",
        "--db-editor-identifier": "#1f1f1f",
        "--db-editor-string": "#0451a5",
        "--db-editor-number": "#098658",
        "--db-editor-variable": "#001080",
      };

      return tokens[token] ?? "";
    });

    expect(theme.base).toBe("vs");
    expect(theme.colors["editor.background"]).toBe("#ffffff");
    expect(theme.colors["editor.selectionBackground"]).toBe("#add6ff");
    expect(theme.rules).toContainEqual({
      token: "keyword",
      foreground: "0000ff",
    });
    expect(theme.rules).toContainEqual({
      token: "string.sql",
      foreground: "0451a5",
    });
  });

  it("restores the root app theme after reading Monaco CSS tokens", () => {
    const style = document.createElement("style");
    style.textContent = `
      :root[data-app-theme="visual-studio-light"] {
        --db-editor-bg: #ffffff;
        --db-editor-line-highlight-bg: #f5f5f5;
        --db-editor-selection-bg: #add6ff;
        --db-editor-inactive-selection-bg: #e5ebf1;
        --db-editor-cursor: #000000;
        --db-editor-indent-guide: #d0d0d0;
        --db-editor-indent-guide-active: #9f9f9f;
        --db-editor-keyword: #0000ff;
        --db-editor-identifier: #1f1f1f;
        --db-editor-string: #0451a5;
        --db-editor-number: #098658;
        --db-editor-variable: #001080;
      }
    `;
    document.head.appendChild(style);
    document.documentElement.setAttribute(APP_THEME_ATTRIBUTE, "dbadger-dark");

    try {
      const theme = buildMonacoThemeData("visual-studio-light");

      expect(theme.colors["editor.background"]).toBe("#ffffff");
      expect(document.documentElement.getAttribute(APP_THEME_ATTRIBUTE)).toBe(
        "dbadger-dark",
      );
    } finally {
      style.remove();
      document.documentElement.removeAttribute(APP_THEME_ATTRIBUTE);
    }
  });

  it("detects quoted and unquoted parents before a dot", () => {
    expect(getQualifiedCompletionParent("SELECT Orders.")).toBe("Orders");
    expect(getQualifiedCompletionParent('SELECT "Order Items".')).toBe(
      "Order Items",
    );
    expect(getQualifiedCompletionParent("SELECT [Order Items].")).toBe(
      "Order Items",
    );
    expect(getQualifiedCompletionParent("SELECT ")).toBeUndefined();
  });

  it("filters SQL qualified completions to columns for the parent object", () => {
    const entities = [
      entity("Orders", "table"),
      entity("id", "column", "Orders"),
      entity("email", "column", "Customers"),
    ];

    expect(
      filterSqlCompletionEntities(entities, "orders").map((item) => item.label),
    ).toEqual(["id"]);
  });

  it("keeps SQL object and standalone column suggestions outside qualified contexts", () => {
    const entities = [
      entity("Orders", "table"),
      entity("id", "column", "Orders"),
      entity("Person", "label"),
    ];

    expect(
      filterSqlCompletionEntities(entities).map((item) => item.label),
    ).toEqual(["Orders", "id"]);
  });

  it("filters Cypher qualified completions to known properties", () => {
    const entities = [
      entity("Person", "label"),
      entity("KNOWS", "relationshipType"),
      entity("name", "property", "Person"),
    ];

    expect(
      filterCypherCompletionEntities(entities, "n").map((item) => item.label),
    ).toEqual(["name"]);
  });
});
