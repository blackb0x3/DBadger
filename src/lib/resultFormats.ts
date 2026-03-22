import type {
  AppSettings,
  DatabaseKind,
  JsonValue,
  QueryResultOutputFormat,
  QueryResultSet,
  SqlResultColumn,
} from "../types";

export interface ResultTableModel {
  columns: SqlResultColumn[];
  rows: Record<string, JsonValue>[];
}

export function getDefaultResultOutputFormat(
  settings: AppSettings,
  databaseKind: DatabaseKind,
): QueryResultOutputFormat {
  return settings.results.defaultOutputFormats[databaseKind];
}

export function getResultTableModel(
  resultSet: QueryResultSet,
): ResultTableModel | null {
  switch (resultSet.result.kind) {
    case "table":
      return {
        columns: resultSet.result.columns,
        rows: resultSet.result.rows,
      };
    case "documents":
      return getDocumentTableModel(resultSet.result.documents);
    case "message":
      return null;
  }
}

export function getAvailableResultOutputFormats(
  resultSet: QueryResultSet,
): QueryResultOutputFormat[] {
  switch (resultSet.result.kind) {
    case "table":
      return ["table", "json"];
    case "documents": {
      const formats: QueryResultOutputFormat[] = [];
      if (getDocumentTableModel(resultSet.result.documents)) {
        formats.push("table");
      }
      formats.push("json");
      if (resultSet.result.graph && resultSet.result.graph.nodes.length > 0) {
        formats.push("graph");
      }
      return formats;
    }
    case "message":
      return [];
  }
}

export function resolveResultOutputFormat(args: {
  preferredFormat: QueryResultOutputFormat;
  resultSet: QueryResultSet;
}): QueryResultOutputFormat | null {
  const available = getAvailableResultOutputFormats(args.resultSet);

  if (available.length === 0) {
    return null;
  }

  if (available.includes(args.preferredFormat)) {
    return args.preferredFormat;
  }

  if (args.preferredFormat === "graph") {
    return available.includes("json")
      ? "json"
      : available.includes("table")
        ? "table"
        : available[0] ?? null;
  }

  if (args.preferredFormat === "table") {
    return available.includes("json")
      ? "json"
      : available.includes("graph")
        ? "graph"
        : available[0] ?? null;
  }

  return available.includes("table")
    ? "table"
    : available.includes("graph")
      ? "graph"
      : available[0] ?? null;
}

export function toTableJsonValue(
  columns: SqlResultColumn[],
  rows: Record<string, JsonValue>[],
): JsonValue[] {
  return rows.map((row) =>
    Object.fromEntries(columns.map((column) => [column.name, row[column.key] ?? null])),
  );
}

export function getDocumentTableModel(
  documents: JsonValue[],
): ResultTableModel | null {
  const objectDocuments = documents.filter(isRecord);
  if (objectDocuments.length !== documents.length) {
    return null;
  }

  const columnKeys = Array.from(
    new Set(objectDocuments.flatMap((document) => Object.keys(document))),
  );

  return {
    columns: columnKeys.map((columnKey) => ({
      key: columnKey,
      name: columnKey,
      dataType: "mixed",
      nullable: undefined,
    })),
    rows: objectDocuments,
  };
}

function isRecord(value: JsonValue): value is Record<string, JsonValue> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
