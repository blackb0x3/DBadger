// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TableResultsView } from "../components/results/TableResultsView";
import { makeLargeTableRows } from "./fixtures/largeResults";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * 40,
        end: (index + 1) * 40,
      })),
    getTotalSize: () => count * 40,
  }),
}));

afterEach(() => {
  cleanup();
});

describe("TableResultsView", () => {
  it("renders columns, rows, row numbers, column types, and row-limit message", () => {
    render(
      <TableResultsView
        columns={[
          { key: "id", name: "Id", dataType: "integer" },
          { key: "name", name: "Name", dataType: "text" },
        ]}
        rows={[
          { id: 1, name: "Ada" },
          { id: 2, name: "Grace" },
        ]}
        message="Row limit of 2 reached. Showing the first 2 rows."
        showColumnTypes
        showRowNumbers
      />,
    );

    expect(screen.getByText("Id")).toBeTruthy();
    expect(screen.getByText("Name")).toBeTruthy();
    expect(screen.getByText("integer")).toBeTruthy();
    expect(screen.getByText("text")).toBeTruthy();
    expect(screen.getByText("Ada")).toBeTruthy();
    expect(screen.getByText("Grace")).toBeTruthy();
    expect(screen.getAllByText("1").length).toBeGreaterThan(0);
    expect(
      screen.getByText("Row limit of 2 reached. Showing the first 2 rows."),
    ).toBeTruthy();
  });

  it("paginates large result sets before building the table model", () => {
    const rows = makeLargeTableRows(5);

    render(
      <TableResultsView
        columns={[
          { key: "id", name: "Id", dataType: "integer" },
          { key: "name", name: "Name", dataType: "text" },
        ]}
        rows={rows}
        showColumnTypes
        showRowNumbers
        pageSize={2}
      />,
    );

    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
    expect(screen.getByText("Showing rows 1-2 of 5")).toBeTruthy();
    expect(screen.getByText("Row 1")).toBeTruthy();
    expect(screen.queryByText("Row 3")).toBeNull();

    fireEvent.click(screen.getByText("Next"));

    expect(screen.getByText("Page 2 of 3")).toBeTruthy();
    expect(screen.getByText("Showing rows 3-4 of 5")).toBeTruthy();
    expect(screen.getByText("Row 3")).toBeTruthy();
    expect(screen.queryByText("Row 1")).toBeNull();
  });

  it("applies column filtering to the bounded visible page", () => {
    const rows = makeLargeTableRows(5);

    render(
      <TableResultsView
        columns={[
          { key: "id", name: "Id", dataType: "integer" },
          { key: "name", name: "Name", dataType: "text" },
        ]}
        rows={rows}
        showColumnTypes
        showRowNumbers
        pageSize={2}
      />,
    );

    fireEvent.click(screen.getByLabelText("Filter Name"));
    fireEvent.change(screen.getByPlaceholderText("Contains Name"), {
      target: { value: "Row 3" },
    });

    expect(screen.getByText("No rows match the current filters.")).toBeTruthy();
    expect(screen.queryByText("Row 3")).toBeNull();
  });
});
