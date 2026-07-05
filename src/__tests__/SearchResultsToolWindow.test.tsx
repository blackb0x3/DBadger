// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SearchResultsToolWindow } from "../components/SearchResultsToolWindow";
import type { ProjectSearchState } from "../hooks/useProjectSearch";

function searchState(overrides?: Partial<ProjectSearchState>): ProjectSearchState {
  return {
    query: "users_id",
    submittedQuery: "users_id",
    replacement: "users.id",
    submittedReplacement: "users.id",
    submittedCaseSensitive: false,
    caseSensitive: false,
    running: false,
    applying: false,
    scannedFileCount: 1,
    matchedFileCount: 1,
    totalMatchCount: 2,
    files: [
      {
        path: "/tmp/project/users.sql",
        relativePath: "users.sql",
        content: "select users_id;\nselect users_id;",
        replacementContent: "select users.id;\nselect users.id;",
        replacementCount: 2,
        matches: [
          {
            occurrenceIndex: 0,
            lineNumber: 1,
            column: 8,
            lineText: "select users_id;",
            matchText: "users_id",
            replacementText: "users.id",
            replacementLineText: "select users.id;",
          },
          {
            occurrenceIndex: 1,
            lineNumber: 2,
            column: 8,
            lineText: "select users_id;",
            matchText: "users_id",
            replacementText: "users.id",
            replacementLineText: "select users.id;",
          },
        ],
      },
    ],
    applyResult: undefined,
    error: undefined,
    ...overrides,
  };
}

function renderWindow(overrides?: Partial<Parameters<typeof SearchResultsToolWindow>[0]>) {
  const props = {
    project: { rootPath: "/tmp/project", name: "project" },
    searchState: searchState(),
    focusNonce: 0,
    autoRefresh: false,
    onQueryChange: vi.fn(),
    onReplacementChange: vi.fn(),
    onCaseSensitiveChange: vi.fn(),
    onAutoRefreshChange: vi.fn(),
    onSearch: vi.fn(),
    onReplaceAll: vi.fn(),
    onReplaceFile: vi.fn(),
    onReplaceMatch: vi.fn(),
    onCancel: vi.fn(),
    onOpenFile: vi.fn(),
    ...overrides,
  };

  return {
    props,
    view: render(<SearchResultsToolWindow {...props} />),
  };
}

describe("SearchResultsToolWindow", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("routes a match-level replacement with the selected occurrence", () => {
    const { props } = renderWindow();

    const firstMatchReplaceButton = screen.getByRole("button", {
      name: "Replace single match at 1:8 in users.sql",
    });
    fireEvent.click(firstMatchReplaceButton);

    expect(props.onReplaceFile).not.toHaveBeenCalled();
    expect(props.onReplaceMatch).toHaveBeenCalledWith(
      "/tmp/project/users.sql",
      0,
    );
  });

  it("opens match rows with their line and column target", () => {
    const { props } = renderWindow();

    fireEvent.click(screen.getByText("1:8"));

    expect(props.onOpenFile).toHaveBeenCalledWith("/tmp/project/users.sql", {
      lineNumber: 1,
      column: 8,
    });
  });

  it("opens file headers without a specific editor target", () => {
    const { props } = renderWindow();

    fireEvent.click(screen.getByText("users.sql"));

    expect(props.onOpenFile).toHaveBeenCalledWith("/tmp/project/users.sql");
  });
});
