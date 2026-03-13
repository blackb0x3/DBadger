import type { JsonValue, SqlResultColumn } from "../types";

export function toCsv(columns: SqlResultColumn[], rows: Record<string, JsonValue>[]): string {
  const header = columns.map((col) => escapeCsvField(col.name)).join(",");
  const body = rows.map((row) =>
    columns.map((col) => escapeCsvField(formatCsvValue(row[col.key]))).join(","),
  );
  return [header, ...body].join("\n");
}

export function toJsonExport(
  columns: SqlResultColumn[],
  rows: Record<string, JsonValue>[],
): string {
  return JSON.stringify(
    rows.map((row) =>
      Object.fromEntries(columns.map((col) => [col.name, row[col.key]])),
    ),
    null,
    2,
  );
}

export function escapeCsvField(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatCsvValue(value: JsonValue): string {
  if (value === null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
