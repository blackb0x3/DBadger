// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  TOOL_WINDOW_REGISTRY,
  type ToolWindowRenderContext,
} from "../lib/toolWindows";

describe("tool window actions", () => {
  it("uses shared compact button styles for the database schema manager action", () => {
    const onOpenConnectionManager = vi.fn();

    render(
      <>
        {TOOL_WINDOW_REGISTRY.databaseSchemas.getActions?.({
          onOpenConnectionManager,
        } as unknown as ToolWindowRenderContext)}
      </>,
    );

    const manageButton = screen.getByRole("button", { name: "Manage" });

    expect(manageButton.classList.contains("db-button-secondary")).toBe(true);
    expect(manageButton.classList.contains("db-button-compact")).toBe(true);
    expect(manageButton.className).not.toContain("db-pill");
  });
});
