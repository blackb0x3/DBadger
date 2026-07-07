// @vitest-environment jsdom

import { render, within } from "@testing-library/react";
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

  it("uses the shared icon ghost button style for hiding tool windows", () => {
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

    const hideButton = within(container).getByRole("button", { name: "Hide" });

    expect(hideButton.classList.contains("db-button-ghost")).toBe(true);
    expect(hideButton.classList.contains("db-button-icon")).toBe(true);
    expect(hideButton.textContent).not.toContain("Hide");
    expect(hideButton.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 16 16");
    expect(hideButton.querySelector("svg")?.getAttribute("width")).toBe("16");
    expect(hideButton.querySelector("svg")?.style.flexShrink).toBe("0");
    expect(hideButton.querySelector("line")?.getAttribute("x1")).toBe("2");
    expect(hideButton.querySelector("line")?.getAttribute("x2")).toBe("14");
    expect(hideButton.querySelector("line")?.getAttribute("y1")).toBe("8");
    expect(hideButton.querySelector("line")?.getAttribute("y2")).toBe("8");
  });
});
