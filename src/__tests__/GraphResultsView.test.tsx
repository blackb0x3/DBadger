// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GraphResultsView } from "../components/results/GraphResultsView";

describe("GraphResultsView", () => {
  it("renders node and edge counts for graph results", () => {
    const view = render(
      <GraphResultsView
        graph={{
          nodes: [
            { id: "node-1", labels: ["Person"], properties: { name: "Ada" } },
            { id: "node-2", labels: ["Person"], properties: { name: "Grace" } },
          ],
          edges: [
            {
              id: "edge-1",
              type: "KNOWS",
              startNodeId: "node-1",
              endNodeId: "node-2",
              properties: { since: 1843 },
            },
          ],
        }}
      />,
    );

    expect(screen.getByText("Graph view")).toBeTruthy();
    expect(view.container.textContent).toContain("2 nodes · 1 relationships");
    expect(view.container.textContent).toContain("KNOWS");
  });
});
