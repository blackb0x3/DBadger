import { describe, expect, it } from "vitest";

import type { CompletionEntity } from "../lib/completions";
import {
  buildCompletionSuggestionLabel,
  buildMonacoThemeData,
  filterCypherCompletionEntities,
  filterSqlCompletionEntities,
  getQualifiedCompletionParent,
  getSqlCompletionContext,
} from "../lib/monaco";
import { APP_THEME_ATTRIBUTE } from "../lib/appearance";

function entity(
  label: string,
  kind: CompletionEntity["kind"],
  parentLabel?: string,
  qualifier?: string,
  path?: string[],
): CompletionEntity {
  return {
    label,
    kind,
    detail: kind,
    path: path ?? (parentLabel ? [parentLabel, label] : [label]),
    parentLabel,
    qualifier,
  };
}

function labelsForSqlContext(
  entities: CompletionEntity[],
  sqlPrefix: string,
  sqlDocument = sqlPrefix,
): string[] {
  return filterSqlCompletionEntities(
    entities,
    getSqlCompletionContext(sqlPrefix, sqlDocument),
  ).map((item) => item.label);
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

  it("resolves SQL table aliases for qualified column completions", () => {
    const entities = [
      entity("Orders", "table"),
      entity("Id", "column", "Orders"),
      entity("Created", "column", "Orders"),
      entity("Email", "column", "Customers"),
    ];

    expect(
      labelsForSqlContext(
        entities,
        "SELECT TOP 1 o.Id FROM Orders o ORDER BY o.",
      ),
    ).toEqual(["Id", "Created"]);
  });

  it("falls back to all SQL columns for unresolved aliases typed before FROM", () => {
    const entities = [
      entity("Orders", "table"),
      entity("Id", "column", "Orders", "dbo.Orders"),
      entity("Created", "column", "Orders", "dbo.Orders"),
      entity("Email", "column", "Customers", "dbo.Customers"),
    ];

    expect(labelsForSqlContext(entities, "SELECT TOP 1 o.")).toEqual([
      "Id",
      "Created",
      "Email",
    ]);
  });

  it("resolves SQL aliases declared after the completion cursor", () => {
    const entities = [
      entity("Orders", "table"),
      entity("Id", "column", "Orders"),
      entity("Created", "column", "Orders"),
      entity("Email", "column", "Customers"),
    ];

    expect(
      labelsForSqlContext(
        entities,
        "SELECT TOP 1 o.",
        "SELECT TOP 1 o. FROM Orders o ORDER BY o.Created DESC",
      ),
    ).toEqual(["Id", "Created"]);
  });

  it("resolves independent SQL join aliases", () => {
    const entities = [
      entity("Orders", "table"),
      entity("CustomerId", "column", "Orders"),
      entity("Customers", "table"),
      entity("Id", "column", "Customers"),
      entity("Name", "column", "Customers"),
    ];

    expect(
      labelsForSqlContext(
        entities,
        "SELECT * FROM Orders o JOIN Customers c ON c.Id = o.CustomerId WHERE c.",
      ),
    ).toEqual(["Id", "Name"]);
  });

  it("uses multipart SQL alias sources to prefer schema-qualified matches", () => {
    const entities = [
      entity("Id", "column", "Orders", "public.Orders", [
        "app",
        "public",
        "Orders",
        "Id",
      ]),
      entity("Id", "column", "Orders", "dbo.Orders", [
        "app",
        "dbo",
        "Orders",
        "Id",
      ]),
      entity("Created", "column", "Orders", "dbo.Orders", [
        "app",
        "dbo",
        "Orders",
        "Created",
      ]),
    ];

    expect(
      labelsForSqlContext(entities, "SELECT * FROM dbo.Orders AS o WHERE o."),
    ).toEqual(["Id", "Created"]);
  });

  it("does not treat SQL clause keywords as table aliases", () => {
    const entities = [
      entity("Id", "column", "Orders"),
      entity("Created", "column", "Orders"),
    ];

    expect(
      labelsForSqlContext(entities, "SELECT * FROM Orders ORDER."),
    ).toEqual([]);
  });

  it("uses explicit CTE column lists for SQL alias completions", () => {
    expect(
      labelsForSqlContext(
        [],
        "WITH recent (Id, Created) AS (SELECT Id, Created FROM Orders) SELECT * FROM recent r WHERE r.",
      ),
    ).toEqual(["Id", "Created"]);
  });

  it("infers simple CTE columns for SQL alias completions", () => {
    expect(
      labelsForSqlContext(
        [],
        "WITH recent AS (SELECT o.Id AS OrderId FROM Orders o) SELECT * FROM recent r WHERE r.",
      ),
    ).toEqual(["OrderId"]);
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

  it("builds structured labels for qualified field suggestions", () => {
    expect(
      buildCompletionSuggestionLabel(
        entity("id", "column", "Orders", "public.Orders"),
      ),
    ).toEqual({
      label: "id",
      description: "public.Orders",
    });
  });

  it("keeps unqualified suggestion labels as plain strings", () => {
    expect(buildCompletionSuggestionLabel(entity("Orders", "table"))).toBe(
      "Orders",
    );
  });
});
