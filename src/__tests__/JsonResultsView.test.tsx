// @vitest-environment jsdom

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { JsonResultsView } from "../components/results/JsonResultsView";

vi.mock("@monaco-editor/react", () => ({
  default: () => <div data-testid="monaco-editor" />,
}));

describe("JsonResultsView", () => {
  it("renders a document array in preview mode", () => {
    const view = render(
      <JsonResultsView
        value={[
          { id: 1, name: "Ada" },
          { id: 2, name: "Grace" },
        ]}
        editorColorScheme="dbadger-dark"
      />,
    );

    expect(view.container.textContent).toContain("results: [2]");
    expect(view.container.textContent).toContain("name:");
    expect(view.container.textContent).toContain('"Ada"');
    expect(view.container.textContent).toContain('"Grace"');
  });

  it("expands the first result level and keeps nested objects collapsed", () => {
    const view = render(
      <JsonResultsView
        value={[
          {
            _id: { oid: "recHbXrchpjxo9u2T" },
            Sku: "GLOBAL-FAP-12X16",
            ProductSlug: "prod-enhanced-matte-art",
          },
        ]}
        editorColorScheme="dbadger-dark"
      />,
    );

    const details = view.container.querySelectorAll("details");

    expect(details).toHaveLength(3);
    expect(details[0]?.open).toBe(true);
    expect(details[1]?.open).toBe(true);
    expect(details[2]?.open).toBe(false);
    expect(view.container.textContent).toContain("results: [1]");
    expect(view.container.textContent).toContain("0: {3}");
    expect(view.container.textContent).toContain("_id: {1}");
  });
});
