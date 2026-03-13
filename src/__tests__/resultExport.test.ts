import { describe, expect, it } from "vitest";

import {
  escapeCsvField,
  formatCsvValue,
  toCsv,
  toJsonExport,
} from "../lib/resultExport";
import type { SqlResultColumn } from "../types";

function col(name: string, key?: string): SqlResultColumn {
  return { key: key ?? name, name, dataType: "text" };
}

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
