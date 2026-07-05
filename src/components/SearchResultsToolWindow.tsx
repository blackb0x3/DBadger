import { useEffect, useRef } from "react";

import type { ProjectSearchState } from "../hooks/useProjectSearch";
import type { EditorNavigationTarget, WorkspaceProject } from "../types";

export interface SearchResultsToolWindowProps {
  project?: WorkspaceProject;
  searchState: ProjectSearchState;
  focusNonce: number;
  autoRefresh: boolean;
  onQueryChange: (query: string) => void;
  onReplacementChange: (replacement: string) => void;
  onCaseSensitiveChange: (caseSensitive: boolean) => void;
  onAutoRefreshChange: (autoRefresh: boolean) => void;
  onSearch: () => void;
  onReplaceAll: () => void;
  onReplaceFile: (path: string) => void;
  onReplaceMatch: (path: string, occurrenceIndex: number) => void;
  onCancel: () => void;
  onOpenFile: (path: string, target?: Omit<EditorNavigationTarget, "path">) => void;
}

export function SearchResultsToolWindow({
  project,
  searchState,
  focusNonce,
  autoRefresh,
  onQueryChange,
  onReplacementChange,
  onCaseSensitiveChange,
  onAutoRefreshChange,
  onSearch,
  onReplaceAll,
  onReplaceFile,
  onReplaceMatch,
  onCancel,
  onOpenFile,
}: SearchResultsToolWindowProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previewIsCurrent =
    searchState.submittedQuery.length > 0 &&
    searchState.query.trim() === searchState.submittedQuery &&
    searchState.replacement === searchState.submittedReplacement &&
    searchState.caseSensitive === searchState.submittedCaseSensitive;
  const canReplace =
    previewIsCurrent &&
    searchState.files.some((file) => (file.replacementCount ?? 0) > 0) &&
    !searchState.running &&
    !searchState.applying;

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusNonce]);

  if (!project) {
    return (
      <section className="db-panel-muted rounded-2xl border p-3.5">
        <p className="db-text-muted text-[10px] font-semibold uppercase tracking-[0.18em]">
          Find + Replace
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
          Find + Replace
        </label>
        <input
          ref={inputRef}
          type="search"
          value={searchState.query}
          onChange={(event) => onQueryChange(event.currentTarget.value)}
          placeholder={`Find in ${project.name}`}
          className="db-input mt-2 w-full"
        />
        <input
          type="text"
          value={searchState.replacement}
          onChange={(event) => onReplacementChange(event.currentTarget.value)}
          placeholder="Replace with"
          className="db-input mt-2 w-full"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="db-text-secondary inline-flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={searchState.caseSensitive}
                onChange={(event) => onCaseSensitiveChange(event.currentTarget.checked)}
              />
              Case sensitive
            </label>
            <label className="db-text-secondary inline-flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(event) => onAutoRefreshChange(event.currentTarget.checked)}
              />
              Auto refresh
            </label>
          </div>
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
            <button
              type="button"
              className="db-button-secondary"
              disabled={!canReplace}
              onClick={onReplaceAll}
            >
              {searchState.applying ? "Replacing" : "Replace All Matches"}
            </button>
          </div>
        </div>
      </form>

      <div className="min-h-0 flex-1 overflow-auto pt-3">
        <SearchResultsBody
          project={project}
          searchState={searchState}
          previewIsCurrent={previewIsCurrent}
          canReplace={canReplace}
          onReplaceFile={onReplaceFile}
          onReplaceMatch={onReplaceMatch}
          onOpenFile={onOpenFile}
        />
      </div>
    </section>
  );
}

function SearchResultsBody({
  project,
  searchState,
  previewIsCurrent,
  canReplace,
  onReplaceFile,
  onReplaceMatch,
  onOpenFile,
}: {
  project: WorkspaceProject;
  searchState: ProjectSearchState;
  previewIsCurrent: boolean;
  canReplace: boolean;
  onReplaceFile: (path: string) => void;
  onReplaceMatch: (path: string, occurrenceIndex: number) => void;
  onOpenFile: (path: string, target?: Omit<EditorNavigationTarget, "path">) => void;
}) {
  if (searchState.running) {
    return (
      <div className="db-panel-muted rounded-2xl border p-4">
        <p className="db-text-primary text-sm font-medium">
          Finding "{searchState.submittedQuery}"…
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
        <p className="db-text-primary text-sm font-medium">Find in a project folder</p>
        <p className="db-text-muted mt-2 text-sm">
          Enter a regex above to preview matches and replacements in {project.name}.
        </p>
      </div>
    );
  }

  const applyResult = searchState.applyResult;
  const appliedMessage =
    applyResult && applyResult.appliedReplacementCount > 0
      ? `Replaced ${applyResult.appliedReplacementCount} match${
          applyResult.appliedReplacementCount === 1 ? "" : "es"
        } in ${applyResult.appliedFileCount} file${
          applyResult.appliedFileCount === 1 ? "" : "s"
        }.`
      : undefined;
  const blockedMessages = [
    ...(applyResult?.dirtyFiles.length
      ? [`Save or close ${applyResult.dirtyFiles.length} dirty file tab${
          applyResult.dirtyFiles.length === 1 ? "" : "s"
        } before replacing.`]
      : []),
    ...(applyResult?.changedFiles.length
      ? [`${applyResult.changedFiles.length} file${
          applyResult.changedFiles.length === 1 ? " changed" : "s changed"
        } on disk after the preview and were skipped.`]
      : []),
    ...(applyResult?.failedFiles.length
      ? [`${applyResult.failedFiles.length} file${
          applyResult.failedFiles.length === 1 ? "" : "s"
        } could not be updated.`]
      : []),
  ];

  if (searchState.files.length === 0 && appliedMessage) {
    return (
      <div className="db-panel-muted rounded-2xl border p-4">
        <p className="db-text-primary text-sm font-medium">{appliedMessage}</p>
        {blockedMessages.length > 0 ? (
          <p className="db-text-muted mt-2 text-xs">{blockedMessages.join(" ")}</p>
        ) : null}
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
          Find: "{searchState.submittedQuery}" • Replace: "{searchState.submittedReplacement}" •
          Scanned {searchState.scannedFileCount} file
          {searchState.scannedFileCount === 1 ? "" : "s"}
        </p>
        {!previewIsCurrent ? (
          <p className="db-text-muted mt-2 text-xs">
            Run Find again before replacing with the current values.
          </p>
        ) : null}
        {appliedMessage ? (
          <p className="db-text-primary mt-2 text-xs">{appliedMessage}</p>
        ) : null}
        {blockedMessages.length > 0 ? (
          <p className="db-text-muted mt-2 text-xs">{blockedMessages.join(" ")}</p>
        ) : null}
      </div>

      {searchState.files.map((file) => (
        <article
          key={file.path}
          className="db-panel-soft overflow-hidden rounded-2xl border"
        >
          <header className="flex items-start justify-between gap-3 border-b border-[color:var(--db-border-strong)] px-3 py-3">
            <button
              type="button"
              className="min-w-0 flex-1 text-left"
              onClick={() => onOpenFile(file.path)}
            >
              <p className="db-text-primary truncate text-sm font-medium">
                {file.relativePath || file.path}
              </p>
              <p className="db-text-muted mt-1 truncate text-[11px]" title={file.path}>
                {file.path}
              </p>
            </button>
            <button
              type="button"
              className="db-button-secondary shrink-0"
              disabled={!canReplace || (file.replacementCount ?? 0) === 0}
              aria-label={`Replace all matches in ${file.relativePath || file.path}`}
              title="Replace all matches in this file"
              onClick={() => onReplaceFile(file.path)}
            >
              Replace File
            </button>
          </header>
          <div className="divide-y divide-[color:var(--db-border-subtle)]">
            {file.matches.map((match, index) => (
              <div
                key={`${file.path}:${match.lineNumber}:${match.column}:${index}`}
                className="db-table-row flex w-full items-start gap-3 px-3 py-2 text-left transition hover:bg-[color:var(--db-surface-hover)]"
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  onClick={() =>
                    onOpenFile(file.path, {
                      lineNumber: match.lineNumber,
                      column: match.column,
                    })
                  }
                >
                  <span className="db-badge mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.14em]">
                    {match.lineNumber}:{match.column}
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="db-text-secondary block truncate font-mono text-xs">
                      {match.lineText.trim() || "(blank line)"}
                    </span>
                    {match.replacementLineText !== undefined &&
                    match.replacementLineText !== match.lineText ? (
                      <span className="db-text-primary block truncate font-mono text-xs">
                        {match.replacementLineText.trim() || "(blank line)"}
                      </span>
                    ) : null}
                  </span>
                </button>
                <button
                  type="button"
                  className="db-button-secondary db-button-compact shrink-0"
                  disabled={!canReplace || match.occurrenceIndex === undefined}
                  aria-label={`Replace single match at ${match.lineNumber}:${match.column} in ${
                    file.relativePath || file.path
                  }`}
                  title="Replace only this match"
                  onClick={() => {
                    if (match.occurrenceIndex !== undefined) {
                      onReplaceMatch(file.path, match.occurrenceIndex);
                    }
                  }}
                >
                  Replace One
                </button>
              </div>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}
