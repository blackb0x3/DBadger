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
});
