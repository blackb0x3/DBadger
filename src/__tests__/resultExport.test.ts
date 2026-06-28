import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-dialog", () => ({
  save: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  writeTextFile: vi.fn(),
}));

import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";

import {
  exportResultSet,
  escapeCsvField,
  formatCsvValue,
  getAvailableResultExportFormats,
  getResultExportPayload,
  toCsv,
  toJsonExport,
} from "../lib/resultExport";
import type { QueryResultSet, SqlResultColumn } from "../types";
import { makeLargeTableRows } from "./fixtures/largeResults";

const mockSave = vi.mocked(save);
const mockWriteTextFile = vi.mocked(writeTextFile);

function col(name: string, key?: string): SqlResultColumn {
  return { key: key ?? name, name, dataType: "text" };
}

function makeTableResultSet(): QueryResultSet {
  return {
    id: "result-1",
    label: "Orders Report",
    result: {
      kind: "table",
      columns: [col("id"), col("value")],
      rows: [{ id: 1, value: "alpha" }],
      rowCount: 1,
    },
  };
}

function makeDocumentResultSet(): QueryResultSet {
  return {
    id: "result-2",
    label: "Docs",
    result: {
      kind: "documents",
      documents: ["plain text"],
      rowCount: 1,
    },
  };
}

function makeMessageResultSet(): QueryResultSet {
  return {
    id: "result-3",
    label: "Status",
    result: {
      kind: "message",
      message: "Updated 3 rows",
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("escapeCsvField", () => {
  it("returns plain values unchanged", () => {
    expect(escapeCsvField("hello")).toBe("hello");
  });

  it("wraps values containing commas", () => {
    expect(escapeCsvField("a,b")).toBe('"a,b"');
  });

  it("wraps values containing newlines", () => {
    expect(escapeCsvField("line1\nline2")).toBe('"line1\nline2"');
  });

  it("escapes double quotes inside wrapped values", () => {
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
  });

  it("handles values with both commas and quotes", () => {
    expect(escapeCsvField('"a",b')).toBe('"""a"",b"');
  });

  it("returns empty string unchanged", () => {
    expect(escapeCsvField("")).toBe("");
  });

  it.each(["=formula", "+formula", "-formula", "@formula", "\tformula"])(
    "neutralizes spreadsheet formula prefix %s",
    (value) => {
      expect(escapeCsvField(value)).toBe(`'${value}`);
    },
  );

  it("neutralizes and quotes carriage-return-prefixed values", () => {
    expect(escapeCsvField("\rformula")).toBe('"\'\rformula"');
  });

  it("quotes neutralized values when CSV escaping is also required", () => {
    expect(escapeCsvField('=cmd,"x"')).toBe('"\'=cmd,""x"""');
  });
});

describe("formatCsvValue", () => {
  it("returns empty string for null", () => {
    expect(formatCsvValue(null)).toBe("");
  });

  it("stringifies objects as JSON", () => {
    expect(formatCsvValue({ a: 1 })).toBe('{"a":1}');
  });

  it("stringifies arrays as JSON", () => {
    expect(formatCsvValue([1, 2])).toBe("[1,2]");
  });

  it("converts numbers to string", () => {
    expect(formatCsvValue(42)).toBe("42");
  });

  it("converts booleans to string", () => {
    expect(formatCsvValue(true)).toBe("true");
  });

  it("passes strings through", () => {
    expect(formatCsvValue("hello")).toBe("hello");
  });
});

describe("toCsv", () => {
  it("produces header-only output for empty rows", () => {
    const columns = [col("name"), col("age")];
    expect(toCsv(columns, [])).toBe("name,age");
  });

  it("formats rows using column keys", () => {
    const columns = [col("name", "col_0"), col("value", "col_1")];
    const rows = [
      { col_0: "Alice", col_1: 30 },
      { col_0: "Bob", col_1: 25 },
    ];
    expect(toCsv(columns, rows)).toBe("name,value\nAlice,30\nBob,25");
  });

  it("escapes special characters in data", () => {
    const columns = [col("note")];
    const rows = [{ note: "has, comma" }];
    expect(toCsv(columns, rows)).toBe('note\n"has, comma"');
  });

  it("renders null values as empty cells", () => {
    const columns = [col("a"), col("b")];
    const rows = [{ a: "x", b: null }];
    expect(toCsv(columns, rows)).toBe("a,b\nx,");
  });

  it("escapes column names that contain commas", () => {
    const columns = [col("a,b")];
    const rows = [{ "a,b": 1 }];
    expect(toCsv(columns, rows)).toBe('"a,b"\n1');
  });

  it("neutralizes spreadsheet formulas in exported cells", () => {
    const columns = [col("payload")];
    const rows = [{ payload: "=cmd|' /C calc'!A0" }];
    expect(toCsv(columns, rows)).toBe("payload\n'=cmd|' /C calc'!A0");
  });
});

describe("toJsonExport", () => {
  it("returns a pretty-printed JSON array using column names", () => {
    const columns = [col("id", "col_0"), col("name", "col_1")];
    const rows = [{ col_0: 1, col_1: "Alice" }];
    const result = JSON.parse(toJsonExport(columns, rows));
    expect(result).toEqual([{ id: 1, name: "Alice" }]);
  });

  it("returns empty array for no rows", () => {
    const columns = [col("x")];
    expect(JSON.parse(toJsonExport(columns, []))).toEqual([]);
  });

  it("preserves null values", () => {
    const columns = [col("a")];
    const rows = [{ a: null }];
    const result = JSON.parse(toJsonExport(columns, rows));
    expect(result).toEqual([{ a: null }]);
  });
});

describe("getResultExportPayload", () => {
  it("returns csv and json payloads for table results", () => {
    expect(getResultExportPayload(makeTableResultSet())).toMatchObject({
      csvText: "id,value\n1,alpha",
      jsonText: expect.stringContaining('"id": 1'),
    });
  });

  it("exports the complete result set, not only the first visible page", () => {
    const rows = makeLargeTableRows(1_001);
    const payload = getResultExportPayload({
      id: "result-large",
      label: "Large Result",
      result: {
        kind: "table",
        columns: [col("id"), col("name"), col("status")],
        rows,
        rowCount: rows.length,
      },
    });

    expect(payload?.csvText).toContain("1001,Row 1001,open");
    expect(payload?.jsonText).toContain('"name": "Row 1001"');
  });

  it("returns json-only compatible exports for message results", () => {
    expect(getResultExportPayload(makeMessageResultSet())).toBeNull();
  });
});

describe("getAvailableResultExportFormats", () => {
  it("includes csv and json for table results", () => {
    expect(getAvailableResultExportFormats(makeTableResultSet())).toEqual(["csv", "json"]);
  });

  it("includes json for document results", () => {
    expect(getAvailableResultExportFormats(makeDocumentResultSet())).toEqual(["json"]);
  });

  it("returns no formats for message results", () => {
    expect(getAvailableResultExportFormats(makeMessageResultSet())).toEqual([]);
  });
});

describe("exportResultSet", () => {
  it("writes the selected export format to the chosen path", async () => {
    mockSave.mockResolvedValue("/tmp/orders-report.csv");

    const destination = await exportResultSet(makeTableResultSet(), "csv");

    expect(destination).toBe("/tmp/orders-report.csv");
    expect(mockSave).toHaveBeenCalledWith({
      title: "Export Active Results as CSV",
      defaultPath: "orders-report.csv",
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/tmp/orders-report.csv",
      "id,value\n1,alpha",
    );
  });

  it("returns undefined when the user cancels the save dialog", async () => {
    mockSave.mockResolvedValue(null);

    const destination = await exportResultSet(makeDocumentResultSet(), "json");

    expect(destination).toBeUndefined();
    expect(mockWriteTextFile).not.toHaveBeenCalled();
  });

  it("throws when the requested export format is unavailable", async () => {
    await expect(exportResultSet(makeDocumentResultSet(), "csv")).rejects.toThrow(
      "cannot be exported as CSV",
    );
    expect(mockSave).not.toHaveBeenCalled();
  });
});
