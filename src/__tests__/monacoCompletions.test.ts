import { describe, expect, it } from "vitest";

import type { CompletionEntity } from "../lib/completions";
import {
  filterCypherCompletionEntities,
  filterSqlCompletionEntities,
  getQualifiedCompletionParent,
} from "../lib/monaco";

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
