// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SnippetsToolWindow } from "../components/SnippetsToolWindow";
import type { QuerySnippet } from "../types";

function snippet(overrides?: Partial<QuerySnippet>): QuerySnippet {
  return {
    id: "snippet-1",
    name: "List users",
    databaseKinds: ["postgresql"],
    query: "SELECT * FROM users;",
    tags: ["admin"],
    folderPath: "Queries",
    createdAt: "2026-07-03T00:00:00.000Z",
    updatedAt: "2026-07-03T00:00:00.000Z",
    ...overrides,
  };
}

function renderWindow(overrides?: Partial<Parameters<typeof SnippetsToolWindow>[0]>) {
  const props = {
    appSnippets: [snippet()],
    projectSnippets: [],
    projectAvailable: true,
    activeDatabaseKind: "postgresql" as const,
    onSaveSnippet: vi.fn().mockResolvedValue(undefined),
    onDeleteSnippet: vi.fn().mockResolvedValue(undefined),
    onCreateQueryTab: vi.fn(),
    onImportSnippets: vi.fn().mockResolvedValue(undefined),
    onExportSnippets: vi.fn().mockResolvedValue(undefined),
    onNotify: vi.fn(),
    ...overrides,
  };

  return {
    props,
    view: render(<SnippetsToolWindow {...props} />),
  };
}

describe("SnippetsToolWindow", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("creates a snippet through the editor", () => {
    const { props } = renderWindow({ appSnippets: [] });

    fireEvent.click(screen.getByRole("button", { name: /add/i }));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "List orders" },
    });
    fireEvent.change(screen.getByLabelText("Query"), {
      target: { value: "SELECT * FROM orders;" },
    });
    fireEvent.change(screen.getByLabelText("Tags"), {
      target: { value: "sales, reporting" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(props.onSaveSnippet).toHaveBeenCalledWith(
      "app",
      expect.objectContaining({
        name: "List orders",
        databaseKinds: ["postgresql"],
        query: "SELECT * FROM orders;",
        tags: ["sales", "reporting"],
      }),
    );
  });

  it("edits and deletes snippets", () => {
    const { props } = renderWindow();

    fireEvent.click(screen.getByTitle("Edit snippet"));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "List active users" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(props.onSaveSnippet).toHaveBeenCalledWith(
      "app",
      expect.objectContaining({
        existing: props.appSnippets[0],
        name: "List active users",
      }),
    );

    fireEvent.click(screen.getByTitle("Delete snippet"));
    expect(props.onDeleteSnippet).toHaveBeenCalledWith("app", props.appSnippets[0]);
  });

  it("filters and groups visible snippets", () => {
    renderWindow({
      appSnippets: [
        snippet(),
        snippet({
          id: "snippet-2",
          name: "Movie lookup",
          databaseKinds: ["mongodb"],
          tags: ["movies"],
          folderPath: "Documents",
          query: "{ \"collection\": \"movies\" }",
        }),
      ],
    });

    fireEvent.change(screen.getByLabelText("Filter snippets by database"), {
      target: { value: "mongodb" },
    });

    expect(screen.getAllByText("Documents").length).toBeGreaterThan(0);
    expect(screen.getByText("Movie lookup")).toBeTruthy();
    expect(screen.queryByText("List users")).toBeNull();
  });

  it("routes new-tab, import, and export actions", () => {
    const { props } = renderWindow();

    fireEvent.click(screen.getByTitle("New query tab"));
    expect(props.onCreateQueryTab).toHaveBeenCalledWith("app", props.appSnippets[0]);

    fireEvent.click(screen.getByRole("button", { name: /import/i }));
    expect(props.onImportSnippets).toHaveBeenCalledWith("app");

    fireEvent.click(screen.getByRole("button", { name: /export/i }));
    expect(props.onExportSnippets).toHaveBeenCalledWith("app", props.appSnippets);
  });
});
