import { useEffect, useRef } from "react";

import type { ProjectSearchState } from "../hooks/useProjectSearch";
import type {
  EditorNavigationTarget,
  ProjectSearchMatch,
  WorkspaceProject,
} from "../types";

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
  onReplaceLine: (path: string, lineNumber: number) => void;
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
  onReplaceLine,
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
          onReplaceLine={onReplaceLine}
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
  onReplaceLine,
  onOpenFile,
}: {
  project: WorkspaceProject;
  searchState: ProjectSearchState;
  previewIsCurrent: boolean;
  canReplace: boolean;
  onReplaceFile: (path: string) => void;
  onReplaceMatch: (path: string, occurrenceIndex: number) => void;
  onReplaceLine: (path: string, lineNumber: number) => void;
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
            {groupMatchesByLine(file.matches).map((lineGroup) => (
              <div
                key={`${file.path}:${lineGroup.lineNumber}`}
                className="db-table-row px-3 py-2 transition hover:bg-[color:var(--db-surface-hover)]"
              >
                <div className="flex w-full items-start gap-3">
                  <button
                    type="button"
                    className="db-badge mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] transition hover:text-[color:var(--db-text-primary)]"
                    onClick={() =>
                      onOpenFile(file.path, {
                        lineNumber: lineGroup.lineNumber,
                        column: lineGroup.matches[0]?.column ?? 1,
                      })
                    }
                  >
                    {lineGroup.lineNumber}
                  </button>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div
                      className="db-text-secondary block cursor-pointer truncate font-mono text-xs"
                      title={lineGroup.lineText}
                      onClick={() =>
                        onOpenFile(file.path, {
                          lineNumber: lineGroup.lineNumber,
                          column: lineGroup.matches[0]?.column ?? 1,
                        })
                      }
                    >
                      {renderLineTextWithMatchChips({
                        lineGroup,
                        fileLabel: file.relativePath || file.path,
                        canReplace,
                        onReplaceMatch: (occurrenceIndex) =>
                          onReplaceMatch(file.path, occurrenceIndex),
                      })}
                    </div>
                    {lineGroup.replacementLineText !== undefined &&
                    lineGroup.replacementLineText !== lineGroup.lineText ? (
                      <span className="db-text-primary block truncate font-mono text-xs">
                        {lineGroup.replacementLineText.trim() || "(blank line)"}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="db-button-secondary db-button-compact shrink-0"
                    disabled={!canReplace || lineGroup.replacementLineText === undefined}
                    aria-label={`Replace all matches on line ${lineGroup.lineNumber} in ${
                      file.relativePath || file.path
                    }`}
                    title={`Replace all matches on line ${lineGroup.lineNumber}`}
                    onClick={() => onReplaceLine(file.path, lineGroup.lineNumber)}
                  >
                    Replace Line {lineGroup.lineNumber}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

interface SearchMatchLineGroup {
  lineNumber: number;
  lineText: string;
  replacementLineText?: string;
  matches: ProjectSearchMatch[];
}

function groupMatchesByLine(matches: ProjectSearchMatch[]) {
  const groups: SearchMatchLineGroup[] = [];
  const groupsByLine = new Map<number, SearchMatchLineGroup>();

  for (const match of matches) {
    let group = groupsByLine.get(match.lineNumber);

    if (!group) {
      group = {
        lineNumber: match.lineNumber,
        lineText: match.lineText,
        replacementLineText: match.replacementLineText,
        matches: [],
      };
      groupsByLine.set(match.lineNumber, group);
      groups.push(group);
    }

    group.matches.push(match);
  }

  return groups;
}

function renderLineTextWithMatchChips({
  lineGroup,
  fileLabel,
  canReplace,
  onReplaceMatch,
}: {
  lineGroup: SearchMatchLineGroup;
  fileLabel: string;
  canReplace: boolean;
  onReplaceMatch: (occurrenceIndex: number) => void;
}) {
  if (lineGroup.lineText.length === 0) {
    return lineGroup.matches.map((match, index) =>
      renderMatchChip({
        match,
        index,
        label: "match",
        fileLabel,
        canReplace,
        onReplaceMatch,
      }),
    );
  }

  const segments = [];
  const matches = [...lineGroup.matches].sort((left, right) =>
    left.column - right.column ||
    (left.occurrenceIndex ?? 0) - (right.occurrenceIndex ?? 0),
  );
  let cursor = 0;

  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index]!;
    const matchText = match.matchText ?? "";
    const start = Math.max(
      cursor,
      Math.min(lineGroup.lineText.length, match.column - 1),
    );

    if (start > cursor) {
      segments.push(lineGroup.lineText.slice(cursor, start));
    }

    segments.push(
      renderMatchChip({
        match,
        index,
        label: matchText || "match",
        fileLabel,
        canReplace,
        onReplaceMatch,
      }),
    );

    cursor = matchText.length > 0
      ? Math.min(lineGroup.lineText.length, start + matchText.length)
      : start;
  }

  if (cursor < lineGroup.lineText.length) {
    segments.push(lineGroup.lineText.slice(cursor));
  }

  return segments;
}

function renderMatchChip({
  match,
  index,
  label,
  fileLabel,
  canReplace,
  onReplaceMatch,
}: {
  match: ProjectSearchMatch;
  index: number;
  label: string;
  fileLabel: string;
  canReplace: boolean;
  onReplaceMatch: (occurrenceIndex: number) => void;
}) {
  return (
    <button
      key={`${match.lineNumber}:${match.column}:${match.occurrenceIndex ?? "unknown"}`}
      type="button"
      className="mx-0.5 inline-flex max-w-40 items-baseline gap-1 rounded border border-[color:var(--db-accent-border)] bg-[color:var(--db-accent-soft-bg)] px-1 py-0 align-baseline text-[11px] font-semibold text-[color:var(--db-accent-text)] transition hover:bg-[color:var(--db-accent-muted-bg)] hover:text-[color:var(--db-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--db-accent-border)] disabled:opacity-45"
      disabled={!canReplace || match.occurrenceIndex === undefined}
      aria-label={`Replace match at ${match.lineNumber}:${match.column} in ${fileLabel}`}
      title={`Replace match at ${match.lineNumber}:${match.column}`}
      onClick={(event) => {
        event.stopPropagation();

        if (match.occurrenceIndex !== undefined) {
          onReplaceMatch(match.occurrenceIndex);
        }
      }}
    >
      <span className="text-[9px] font-bold text-[color:var(--db-text-muted)]">
        {index + 1}
      </span>
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
}
