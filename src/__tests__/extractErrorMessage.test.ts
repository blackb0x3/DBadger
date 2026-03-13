import { describe, expect, it } from "vitest";

import { extractErrorMessage } from "../types";

describe("extractErrorMessage", () => {
  it("extracts message from a CommandError object", () => {
    expect(extractErrorMessage({ code: "connection", message: "timeout" })).toBe("timeout");
  });

  it("extracts message from a native Error", () => {
    expect(extractErrorMessage(new Error("boom"))).toBe("boom");
  });

  it("prefers CommandError shape over Error prototype", () => {
    const hybrid = Object.assign(new Error("native"), { code: "query", message: "structured" });
    expect(extractErrorMessage(hybrid)).toBe("structured");
  });

  it("converts a plain string", () => {
    expect(extractErrorMessage("something failed")).toBe("something failed");
  });

  it("converts null to string", () => {
    expect(extractErrorMessage(null)).toBe("null");
  });

  it("converts undefined to string", () => {
    expect(extractErrorMessage(undefined)).toBe("undefined");
  });

  it("converts a number to string", () => {
    expect(extractErrorMessage(42)).toBe("42");
  });
});
