import { describe, expect, it } from "vitest";

import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import {
  getAvailableResultOutputFormats,
  getDefaultResultOutputFormat,
  getResultTableModel,
  resolveResultOutputFormat,
  toTableJsonValue,
} from "../lib/resultFormats";
import type { DocumentQueryResultSet, QueryResultSet, TableQueryResultSet } from "../types";

const tableResultSet: QueryResultSet = {
  id: "result-1",
  label: "Results",
  result: {
    kind: "table",
    columns: [
      { key: "id", name: "id", dataType: "int4" },
      { key: "name", name: "name", dataType: "text" },
    ],
    rows: [
      { id: 1, name: "Alice" },
      { id: 2, name: "Bob" },
    ],
    rowCount: 2,
  } satisfies TableQueryResultSet,
};

const documentResultSet: QueryResultSet = {
  id: "result-2",
  label: "Documents",
  result: {
    kind: "documents",
    documents: [
      { id: 1, name: "Alice" },
      { id: 2, name: "Bob" },
    ],
    rowCount: 2,
    graph: {
      nodes: [{ id: "1", labels: ["Person"], properties: { name: "Alice" } }],
      edges: [],
    },
  } satisfies DocumentQueryResultSet,
};

describe("resultFormats", () => {
  it("returns table and json for table results", () => {
    expect(getAvailableResultOutputFormats(tableResultSet)).toEqual(["table", "json"]);
  });

  it("returns table, json, and graph when document results support all three", () => {
    expect(getAvailableResultOutputFormats(documentResultSet)).toEqual([
      "table",
      "json",
      "graph",
    ]);
  });

  it("falls back from graph to json when graph is unavailable", () => {
    expect(
      resolveResultOutputFormat({
        preferredFormat: "graph",
        resultSet: tableResultSet,
      }),
    ).toBe("json");
  });

  it("creates a table model only for flat documents", () => {
    const model = getResultTableModel(documentResultSet);
    expect(model?.columns.map((column) => column.name)).toEqual(["id", "name"]);

    expect(
      getResultTableModel({
        ...documentResultSet,
        result: {
          ...(documentResultSet.result as DocumentQueryResultSet),
          documents: [{ id: 1 }, ["not", "flat"]],
        },
      }),
    ).toBeNull();
  });

  it("serializes table rows into JSON objects using column names", () => {
    const tableResult = tableResultSet.result as TableQueryResultSet;

    expect(toTableJsonValue(tableResult.columns, tableResult.rows)).toEqual([
      { id: 1, name: "Alice" },
      { id: 2, name: "Bob" },
    ]);
  });

  it("reads the default output format from settings by database kind", () => {
    expect(getDefaultResultOutputFormat(DEFAULT_APP_SETTINGS, "postgresql")).toBe("table");
    expect(getDefaultResultOutputFormat(DEFAULT_APP_SETTINGS, "mongodb")).toBe("json");
    expect(getDefaultResultOutputFormat(DEFAULT_APP_SETTINGS, "neo4j")).toBe("graph");
  });
});
