// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DiagnosticsLogsToolWindow } from "../components/DiagnosticsLogsToolWindow";
import {
  getDiagnosticsLogEntries,
  resetDiagnosticsLogsForTests,
} from "../lib/diagnosticsLogs";
import { logger, resetLoggerForTests, setLoggerSink } from "../lib/logger";

describe("DiagnosticsLogsToolWindow", () => {
  afterEach(() => {
    cleanup();
    resetDiagnosticsLogsForTests();
    resetLoggerForTests();
    vi.restoreAllMocks();
  });

  function captureLogsWithoutConsole() {
    setLoggerSink(() => undefined);
  }

  it("shows an empty state when there are no diagnostics entries", () => {
    render(<DiagnosticsLogsToolWindow />);

    expect(screen.getByText("No diagnostics logs")).toBeTruthy();
  });

  it("filters entries by level, source, and workflow", () => {
    captureLogsWithoutConsole();
    logger.info("connection.test.start");
    logger.warn("query.execute.failed");

    render(<DiagnosticsLogsToolWindow />);

    fireEvent.change(screen.getByLabelText("Filter by log level"), {
      target: { value: "warn" },
    });
    expect(screen.getByText("query.execute.failed")).toBeTruthy();
    expect(screen.queryByText("connection.test.start")).toBeNull();

    fireEvent.change(screen.getByLabelText("Filter by log source"), {
      target: { value: "backend" },
    });
    expect(screen.getByText("No matching logs")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Filter by log source"), {
      target: { value: "frontend" },
    });
    fireEvent.change(screen.getByLabelText("Filter by workflow"), {
      target: { value: "query" },
    });
    expect(screen.getByText("query.execute.failed")).toBeTruthy();
  });

  it("searches entries by event text", () => {
    captureLogsWithoutConsole();
    logger.info("connection.test.start");
    logger.info("query.execute.start");

    render(<DiagnosticsLogsToolWindow />);

    fireEvent.change(screen.getByLabelText("Search diagnostics logs"), {
      target: { value: "connection.test" },
    });

    expect(screen.getByText("connection.test.start")).toBeTruthy();
    expect(screen.queryByText("query.execute.start")).toBeNull();
  });

  it("searches entries by sanitized payload text without matching case", () => {
    captureLogsWithoutConsole();
    logger.info("connection.test.start", {
      connectionName: "Reporting Warehouse",
      databaseKind: "postgres",
    });
    logger.info("query.execute.start", {
      databaseKind: "sqlite",
      queryLength: 42,
    });

    render(<DiagnosticsLogsToolWindow />);

    fireEvent.change(screen.getByLabelText("Search diagnostics logs"), {
      target: { value: "reporting warehouse" },
    });

    expect(screen.getByText("connection.test.start")).toBeTruthy();
    expect(screen.queryByText("query.execute.start")).toBeNull();
  });

  it("shows a no-match state when search excludes all entries", () => {
    captureLogsWithoutConsole();
    logger.info("connection.test.start");

    render(<DiagnosticsLogsToolWindow />);

    fireEvent.change(screen.getByLabelText("Search diagnostics logs"), {
      target: { value: "missing text" },
    });

    expect(screen.getByText("No matching logs")).toBeTruthy();
    expect(
      screen.getByText("Adjust the search text, level, source, or workflow filters."),
    ).toBeTruthy();
  });

  it("shows the most recent entries first", () => {
    captureLogsWithoutConsole();
    logger.info("connection.test.start");
    logger.info("query.execute.start");

    render(<DiagnosticsLogsToolWindow />);

    const headings = screen.getAllByRole("heading", { level: 3 });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "query.execute.start",
      "connection.test.start",
    ]);
  });

  it("copies visible entries as JSON Lines", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    captureLogsWithoutConsole();
    logger.info("connection.test.start");
    logger.info("query.execute.start");
    render(<DiagnosticsLogsToolWindow />);

    fireEvent.change(screen.getByLabelText("Filter by workflow"), {
      target: { value: "query" },
    });
    fireEvent.click(screen.getByRole("button", { name: /copy/i }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = writeText.mock.calls[0]?.[0] as string;
    expect(copied.split("\n")).toHaveLength(1);
    expect(JSON.parse(copied)).toMatchObject({
      source: "frontend",
      workflow: "query",
      event: "query.execute.start",
    });
  });

  it("copies only search-matched entries as JSON Lines", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    captureLogsWithoutConsole();
    logger.info("connection.test.start", { connectionName: "Warehouse" });
    logger.info("query.execute.start", { databaseKind: "sqlite" });
    render(<DiagnosticsLogsToolWindow />);

    fireEvent.change(screen.getByLabelText("Search diagnostics logs"), {
      target: { value: "warehouse" },
    });
    fireEvent.click(screen.getByRole("button", { name: /copy/i }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = writeText.mock.calls[0]?.[0] as string;
    expect(copied.split("\n")).toHaveLength(1);
    expect(JSON.parse(copied)).toMatchObject({
      event: "connection.test.start",
      payload: { connectionName: "Warehouse" },
    });
  });

  it("clears only visible entries", () => {
    captureLogsWithoutConsole();
    logger.info("connection.test.start");
    logger.info("query.execute.start");
    render(<DiagnosticsLogsToolWindow />);

    fireEvent.change(screen.getByLabelText("Filter by workflow"), {
      target: { value: "connection" },
    });
    fireEvent.click(screen.getByRole("button", { name: /clear/i }));

    expect(getDiagnosticsLogEntries().map((entry) => entry.event)).toEqual([
      "query.execute.start",
    ]);
    expect(screen.getByText("No matching logs")).toBeTruthy();
  });

  it("clears only search-matched entries", () => {
    captureLogsWithoutConsole();
    logger.info("connection.test.start", { connectionName: "Warehouse" });
    logger.info("query.execute.start", { databaseKind: "sqlite" });
    render(<DiagnosticsLogsToolWindow />);

    fireEvent.change(screen.getByLabelText("Search diagnostics logs"), {
      target: { value: "warehouse" },
    });
    fireEvent.click(screen.getByRole("button", { name: /clear/i }));

    expect(getDiagnosticsLogEntries().map((entry) => entry.event)).toEqual([
      "query.execute.start",
    ]);
    expect(screen.getByText("No matching logs")).toBeTruthy();
  });
});
