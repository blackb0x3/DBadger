// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TableResultsView } from "../components/results/TableResultsView";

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
});
