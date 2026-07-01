import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { logger } from "./logger";

import { getResultTableModel } from "./resultFormats";
import { toTableJsonValue } from "./resultFormats";
import type {
  JsonValue,
  QueryResultSet,
  ResultExportFileFormat,
  SqlResultColumn,
} from "../types";

const RESULT_EXPORT_FILTERS: Record<
  ResultExportFileFormat,
  { name: string; extensions: string[] }
> = {
  csv: {
    name: "CSV",
    extensions: ["csv"],
  },
  json: {
    name: "JSON",
    extensions: ["json"],
  },
};

export interface ResultExportPayload {
  csvText?: string;
  jsonText?: string;
}

export function toCsv(columns: SqlResultColumn[], rows: Record<string, JsonValue>[]): string {
  const header = columns.map((col) => escapeCsvField(col.name)).join(",");
  const body = rows.map((row) =>
    columns.map((col) => escapeCsvField(formatCsvValue(row[col.key] ?? null))).join(","),
  );
  return [header, ...body].join("\n");
}

export function toJsonExport(
  columns: SqlResultColumn[],
  rows: Record<string, JsonValue>[],
): string {
  return JSON.stringify(toTableJsonValue(columns, rows), null, 2);
}

export function getResultExportPayload(resultSet: QueryResultSet): ResultExportPayload | null {
  const tableModel = getResultTableModel(resultSet);

  switch (resultSet.result.kind) {
    case "table":
      return {
        csvText: tableModel ? toCsv(tableModel.columns, tableModel.rows) : undefined,
        jsonText: toJsonExport(resultSet.result.columns, resultSet.result.rows),
      };
    case "documents":
      return {
        csvText: tableModel ? toCsv(tableModel.columns, tableModel.rows) : undefined,
        jsonText: JSON.stringify(resultSet.result.documents, null, 2),
      };
    case "message":
      return null;
  }
}

export function getAvailableResultExportFormats(
  resultSet: QueryResultSet,
): ResultExportFileFormat[] {
  const payload = getResultExportPayload(resultSet);

  if (!payload) {
    return [];
  }

  return (Object.entries(payload) as Array<[keyof ResultExportPayload, string | undefined]>)
    .filter(([, value]) => typeof value === "string")
    .map(([key]) => (key === "csvText" ? "csv" : "json"));
}

export async function exportResultSet(
  resultSet: QueryResultSet,
  format: ResultExportFileFormat,
): Promise<string | undefined> {
  logger.info("results.export.start", {
    resultSetId: resultSet.id,
    resultKind: resultSet.result.kind,
    format,
    rowCount: "rowCount" in resultSet.result ? resultSet.result.rowCount : undefined,
  });
  const payload = getResultExportPayload(resultSet);
  const exportText = format === "csv" ? payload?.csvText : payload?.jsonText;

  if (!exportText) {
    throw new Error(`The active result set cannot be exported as ${format.toUpperCase()}.`);
  }

  const destination = await save({
    title: `Export Active Results as ${format.toUpperCase()}`,
    defaultPath: `${sanitizeExportBaseName(resultSet.label)}.${format}`,
    filters: [RESULT_EXPORT_FILTERS[format]],
  });

  if (!destination) {
    logger.info("results.export.cancelled", {
      resultSetId: resultSet.id,
      format,
    });
    return undefined;
  }

  await writeTextFile(destination, exportText);
  logger.info("results.export.success", {
    resultSetId: resultSet.id,
    format,
    destination,
  });
  return destination;
}

export function escapeCsvField(value: string): string {
  const safeValue = neutralizeSpreadsheetFormula(value);
  if (
    safeValue.includes(",") ||
    safeValue.includes('"') ||
    safeValue.includes("\n") ||
    safeValue.includes("\r")
  ) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }
  return safeValue;
}

export function formatCsvValue(value: JsonValue): string {
  if (value === null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function sanitizeExportBaseName(label: string) {
  const normalized = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || "results";
}

function neutralizeSpreadsheetFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
