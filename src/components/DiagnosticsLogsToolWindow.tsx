import { useMemo, useState, useSyncExternalStore } from "react";
import { LuCopy, LuTrash2 } from "react-icons/lu";

import {
  clearDiagnosticsLogEntries,
  getDiagnosticsLogEntries,
  subscribeDiagnosticsLogs,
  type DiagnosticsLogEntry,
  type DiagnosticsLogSource,
} from "../lib/diagnosticsLogs";
import type { LogLevel } from "../lib/logger";

type DiagnosticsFilter<T extends string> = "all" | T;
type DiagnosticsLogLevelFilter = DiagnosticsFilter<LogLevel>;
type DiagnosticsLogSourceFilter = DiagnosticsFilter<DiagnosticsLogSource>;

export type DiagnosticsLogsToolWindowProps = Record<string, never>;

const LEVELS: Array<{ id: DiagnosticsLogLevelFilter; label: string }> = [
  { id: "all", label: "All levels" },
  { id: "debug", label: "Debug" },
  { id: "info", label: "Info" },
  { id: "warn", label: "Warn" },
  { id: "error", label: "Error" },
];

const SOURCES: Array<{ id: DiagnosticsLogSourceFilter; label: string }> = [
  { id: "all", label: "All sources" },
  { id: "frontend", label: "Frontend" },
  { id: "backend", label: "Backend" },
];

const TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  dateStyle: "short",
  timeStyle: "medium",
});

export function DiagnosticsLogsToolWindow() {
  const entries = useSyncExternalStore(
    subscribeDiagnosticsLogs,
    getDiagnosticsLogEntries,
    getDiagnosticsLogEntries,
  );
  const [levelFilter, setLevelFilter] =
    useState<DiagnosticsLogLevelFilter>("all");
  const [sourceFilter, setSourceFilter] =
    useState<DiagnosticsLogSourceFilter>("all");
  const [workflowFilter, setWorkflowFilter] = useState("all");
  const [searchText, setSearchText] = useState("");
  const workflows = useMemo(
    () => Array.from(new Set(entries.map((entry) => entry.workflow))).sort(),
    [entries],
  );
  const normalizedSearchText = searchText.trim().toLowerCase();
  const visibleEntries = useMemo(
    () =>
      entries.filter(
        (entry) =>
          (levelFilter === "all" || entry.level === levelFilter) &&
          (sourceFilter === "all" || entry.source === sourceFilter) &&
          (workflowFilter === "all" || entry.workflow === workflowFilter) &&
          (normalizedSearchText === "" ||
            getSearchableLogText(entry).includes(normalizedSearchText)),
      ),
    [entries, levelFilter, sourceFilter, workflowFilter, normalizedSearchText],
  );

  async function copyVisibleEntries() {
    const jsonLines = visibleEntries
      .map((entry) => JSON.stringify(entry))
      .join("\n");

    await navigator.clipboard?.writeText(jsonLines);
  }

  function clearVisibleEntries() {
    const visibleIds = new Set(visibleEntries.map((entry) => entry.id));
    clearDiagnosticsLogEntries((entry) => visibleIds.has(entry.id));
  }

  return (
    <section className="flex h-full min-h-0 flex-col p-3">
      <div className="db-panel-muted rounded-2xl border p-3">
        <div className="grid gap-2">
          <input
            aria-label="Search diagnostics logs"
            className="db-input py-2 text-xs"
            placeholder="Search logs"
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.currentTarget.value)}
          />
          <select
            aria-label="Filter by log level"
            className="db-input py-2 text-xs"
            value={levelFilter}
            onChange={(event) =>
              setLevelFilter(event.currentTarget.value as DiagnosticsLogLevelFilter)
            }
          >
            {LEVELS.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by log source"
            className="db-input py-2 text-xs"
            value={sourceFilter}
            onChange={(event) =>
              setSourceFilter(
                event.currentTarget.value as DiagnosticsLogSourceFilter,
              )
            }
          >
            {SOURCES.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by workflow"
            className="db-input py-2 text-xs"
            value={workflowFilter}
            onChange={(event) => setWorkflowFilter(event.currentTarget.value)}
          >
            <option value="all">All workflows</option>
            {workflows.map((workflow) => (
              <option key={workflow} value={workflow}>
                {workflow}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="db-text-muted text-xs">
            {visibleEntries.length} of {entries.length} entries
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="db-button-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              disabled={visibleEntries.length === 0}
              title="Copy visible entries as JSON Lines"
              onClick={() => {
                void copyVisibleEntries();
              }}
            >
              <LuCopy aria-hidden="true" />
              Copy
            </button>
            <button
              type="button"
              className="db-button-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              disabled={visibleEntries.length === 0}
              title="Clear visible entries"
              onClick={clearVisibleEntries}
            >
              <LuTrash2 aria-hidden="true" />
              Clear
            </button>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto pt-3">
        <DiagnosticsLogBody
          entries={entries}
          visibleEntries={visibleEntries}
        />
      </div>
    </section>
  );
}

function DiagnosticsLogBody({
  entries,
  visibleEntries,
}: {
  entries: DiagnosticsLogEntry[];
  visibleEntries: DiagnosticsLogEntry[];
}) {
  if (entries.length === 0) {
    return (
      <section className="db-panel-muted rounded-2xl border border-dashed p-4">
        <h3 className="db-text-primary text-sm font-medium">No diagnostics logs</h3>
        <p className="db-text-muted mt-2 text-sm">
          Current-session workflow logs will appear here.
        </p>
      </section>
    );
  }

  if (visibleEntries.length === 0) {
    return (
      <section className="db-panel-muted rounded-2xl border border-dashed p-4">
        <h3 className="db-text-primary text-sm font-medium">No matching logs</h3>
        <p className="db-text-muted mt-2 text-sm">
          Adjust the search text, level, source, or workflow filters.
        </p>
      </section>
    );
  }

  return (
    <ol className="space-y-2">
      {visibleEntries.map((entry) => (
        <li key={entry.id}>
          <DiagnosticsLogListItem entry={entry} />
        </li>
      ))}
    </ol>
  );
}

function DiagnosticsLogListItem({ entry }: { entry: DiagnosticsLogEntry }) {
  return (
    <article className="db-panel-muted rounded-2xl border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${levelClassName(entry.level)}`}>
          {entry.level}
        </span>
        <span className="db-badge rounded-full px-2 py-0.5 text-[10px] uppercase">
          {entry.source}
        </span>
        <span className="db-text-muted text-xs">
          {formatTimestamp(entry.timestamp)}
        </span>
      </div>
      <h3 className="db-text-primary mt-2 truncate text-sm font-semibold">
        {entry.event}
      </h3>
      <p className="db-text-muted mt-1 text-xs">{entry.workflow}</p>
      {entry.payload ? (
        <pre className="db-code-block mt-2 max-h-36 overflow-auto rounded-xl p-2 text-[11px]">
          {formatPayloadPreview(entry.payload)}
        </pre>
      ) : null}
    </article>
  );
}

function formatTimestamp(value: string) {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp)
    ? value
    : TIME_FORMATTER.format(new Date(timestamp));
}

function formatPayloadPreview(payload: Record<string, unknown>) {
  return JSON.stringify(payload, null, 2);
}

function getSearchableLogText(entry: DiagnosticsLogEntry) {
  return [
    entry.timestamp,
    formatTimestamp(entry.timestamp),
    entry.level,
    entry.source,
    entry.workflow,
    entry.event,
    entry.payload ? formatPayloadPreview(entry.payload) : "",
  ]
    .join("\n")
    .toLowerCase();
}

function levelClassName(level: LogLevel) {
  switch (level) {
    case "debug":
      return "bg-slate-500/15 text-slate-300";
    case "info":
      return "bg-sky-500/15 text-sky-300";
    case "warn":
      return "bg-amber-500/15 text-amber-300";
    case "error":
      return "bg-rose-500/15 text-rose-300";
  }
}
