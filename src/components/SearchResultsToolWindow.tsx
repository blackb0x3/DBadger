import { useEffect, useRef } from "react";

import type { ProjectSearchState } from "../hooks/useProjectSearch";
import type { WorkspaceProject } from "../types";

export interface SearchResultsToolWindowProps {
  project?: WorkspaceProject;
  searchState: ProjectSearchState;
  focusNonce: number;
  onQueryChange: (query: string) => void;
  onCaseSensitiveChange: (caseSensitive: boolean) => void;
  onSearch: () => void;
  onCancel: () => void;
  onOpenFile: (path: string) => void;
}

export function SearchResultsToolWindow({
  project,
  searchState,
  focusNonce,
  onQueryChange,
  onCaseSensitiveChange,
  onSearch,
  onCancel,
  onOpenFile,
}: SearchResultsToolWindowProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusNonce]);

  if (!project) {
    return (
      <section className="db-panel-muted rounded-2xl border p-3.5">
        <p className="db-text-muted text-[10px] font-semibold uppercase tracking-[0.18em]">
          Search
        </p>
        <h3 className="db-text-primary mt-1.5 font-display text-base">
          No folder open
        </h3>
        <p className="db-text-muted mt-3 text-sm">
          Open a project folder to search across files from the menu or the Project files tool
          window.
        </p>
      </section>
    );
  }

  return (
    <section className="flex h-full min-h-0 flex-col p-3">
      <form
        className="db-panel-muted rounded-2xl border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch();
        }}
      >
        <label className="db-text-muted text-[10px] font-semibold uppercase tracking-[0.18em]">
          Find in files
        </label>
        <input
          ref={inputRef}
          type="search"
          value={searchState.query}
          onChange={(event) => onQueryChange(event.currentTarget.value)}
          placeholder={`Search in ${project.name}`}
          className="db-input mt-2 w-full"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="db-text-secondary inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={searchState.caseSensitive}
              onChange={(event) => onCaseSensitiveChange(event.currentTarget.checked)}
            />
            Case sensitive
          </label>
          <div className="flex items-center gap-2">
            {searchState.running ? (
              <button
                type="button"
                className="db-button-secondary"
                onClick={onCancel}
              >
                Cancel
              </button>
            ) : null}
            <button
              type="submit"
              className="db-button-secondary"
              disabled={searchState.query.trim().length === 0}
            >
              Find
            </button>
          </div>
        </div>
      </form>

      <div className="min-h-0 flex-1 overflow-auto pt-3">
        <SearchResultsBody
          project={project}
          searchState={searchState}
          onOpenFile={onOpenFile}
        />
      </div>
    </section>
  );
}

function SearchResultsBody({
  project,
  searchState,
  onOpenFile,
}: {
  project: WorkspaceProject;
  searchState: ProjectSearchState;
  onOpenFile: (path: string) => void;
}) {
  if (searchState.running) {
    return (
      <div className="db-panel-muted rounded-2xl border p-4">
        <p className="db-text-primary text-sm font-medium">
          Searching for "{searchState.submittedQuery}"…
        </p>
        <p className="db-text-muted mt-2 text-xs">
          Scanning files in {project.rootPath}
        </p>
      </div>
    );
  }

  if (searchState.error) {
    return (
      <div className="db-alert-danger rounded-2xl p-4 text-sm">
        {searchState.error}
      </div>
    );
  }

  if (searchState.submittedQuery.length === 0) {
    return (
      <div className="db-panel-muted rounded-2xl border border-dashed p-4">
        <p className="db-text-primary text-sm font-medium">Search a project folder</p>
        <p className="db-text-muted mt-2 text-sm">
          Enter a phrase above to scan files in {project.name}.
        </p>
      </div>
    );
  }

  if (searchState.files.length === 0) {
    return (
      <div className="db-panel-muted rounded-2xl border p-4">
        <p className="db-text-primary text-sm font-medium">
          No matches found for "{searchState.submittedQuery}"
        </p>
        <p className="db-text-muted mt-2 text-xs">
          Scanned {searchState.scannedFileCount} file
          {searchState.scannedFileCount === 1 ? "" : "s"}.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="db-panel-muted rounded-2xl border p-3">
        <p className="db-text-primary text-sm font-medium">
          {searchState.totalMatchCount} match{searchState.totalMatchCount === 1 ? "" : "es"} in{" "}
          {searchState.matchedFileCount} file{searchState.matchedFileCount === 1 ? "" : "s"}
        </p>
        <p className="db-text-muted mt-1 text-xs">
          Query: "{searchState.submittedQuery}" • Scanned {searchState.scannedFileCount} file
          {searchState.scannedFileCount === 1 ? "" : "s"}
        </p>
      </div>

      {searchState.files.map((file) => (
        <article
          key={file.path}
          className="db-panel-soft overflow-hidden rounded-2xl border"
        >
          <header className="border-b border-[color:var(--db-border-strong)] px-3 py-3">
            <button
              type="button"
              className="w-full text-left"
              onClick={() => onOpenFile(file.path)}
            >
              <p className="db-text-primary truncate text-sm font-medium">
                {file.relativePath || file.path}
              </p>
              <p className="db-text-muted mt-1 truncate text-[11px]" title={file.path}>
                {file.path}
              </p>
            </button>
          </header>
          <div className="divide-y divide-[color:var(--db-border-subtle)]">
            {file.matches.map((match, index) => (
              <button
                key={`${file.path}:${match.lineNumber}:${match.column}:${index}`}
                type="button"
                className="db-table-row hover:bg-[color:var(--db-surface-hover)] flex w-full items-start gap-3 px-3 py-2 text-left transition"
                onClick={() => onOpenFile(file.path)}
              >
                <span className="db-badge mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.14em]">
                  {match.lineNumber}:{match.column}
                </span>
                <span className="db-text-secondary min-w-0 flex-1 truncate font-mono text-xs">
                  {match.lineText.trim() || "(blank line)"}
                </span>
              </button>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}
