import { describe, expect, it } from "vitest";

import { clampPaneRatio } from "../components/SplitPane";

describe("clampPaneRatio", () => {
  it("returns the direct ratio when the pointer offset is inside the allowed range", () => {
    expect(clampPaneRatio(250, 1000, 220, 520)).toBe(0.25);
  });

  it("clamps to the minimum primary size", () => {
    expect(clampPaneRatio(120, 1000, 220, 520)).toBe(0.22);
  });

  it("clamps to preserve the secondary minimum size", () => {
    expect(clampPaneRatio(700, 1000, 220, 520)).toBe(0.48);
  });

  it("falls back to the primary minimum when the container is too small for both minima", () => {
    expect(clampPaneRatio(260, 600, 220, 520)).toBeCloseTo(220 / 600);
  });
});
