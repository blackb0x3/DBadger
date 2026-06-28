// @vitest-environment jsdom

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ToolWindowFrame } from "../components/ToolWindowFrame";

describe("ToolWindowFrame", () => {
  it("constrains the content area so overflowing tool windows can scroll", () => {
    const { container } = render(
      <ToolWindowFrame
        side="left"
        title="Database Schemas"
        activeId="databaseSchemas"
        visibleIds={["databaseSchemas"]}
        getLabel={() => "Database Schemas"}
        onSelect={() => undefined}
        onClose={() => undefined}
      >
        <div>Schema tree</div>
      </ToolWindowFrame>,
    );

    const content = container.querySelector("section > div:last-child");

    expect(content?.classList.contains("min-h-0")).toBe(true);
    expect(content?.classList.contains("flex-1")).toBe(true);
    expect(content?.classList.contains("overflow-y-auto")).toBe(true);
  });
});
