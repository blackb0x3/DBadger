import { useMemo, useState } from "react";
import { LuPlus, LuTrash2 } from "react-icons/lu";

import { databaseLabel } from "../lib/query";
import type { QueryHistoryEntry, QueryHistoryStatus } from "../types";

type QueryHistoryFilter = "all" | QueryHistoryStatus;

export interface QueryHistoryToolWindowProps {
  entries: QueryHistoryEntry[];
  enabled: boolean;
  onClear: () => void;
  onOpenEntry: (entry: QueryHistoryEntry) => void;
  onCreateQueryTab: (entry: QueryHistoryEntry) => void;
}

const FILTERS: Array<{ id: QueryHistoryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "success", label: "Success" },
  { id: "failure", label: "Failure" },
];

const TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  dateStyle: "short",
  timeStyle: "medium",
});

export function QueryHistoryToolWindow({
  entries,
  enabled,
  onClear,
  onOpenEntry,
  onCreateQueryTab,
}: QueryHistoryToolWindowProps) {
  const [filter, setFilter] = useState<QueryHistoryFilter>("all");
  const filteredEntries = useMemo(
    () =>
      filter === "all"
        ? entries
        : entries.filter((entry) => entry.status === filter),
    [entries, filter],
  );

  return (
    <section className="flex h-full min-h-0 flex-col p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="db-segmented-tabs">
          {FILTERS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`db-tab text-xs ${filter === entry.id ? "db-tab-active" : ""}`}
              onClick={() => setFilter(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="db-button-secondary"
          disabled={entries.length === 0}
          title="Clear query history"
          onClick={onClear}
        >
          <LuTrash2 aria-hidden="true" />
          Clear
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto pt-3">
        <QueryHistoryBody
          entries={filteredEntries}
          enabled={enabled}
          filter={filter}
          onOpenEntry={onOpenEntry}
          onCreateQueryTab={onCreateQueryTab}
        />
      </div>
    </section>
  );
}

function QueryHistoryBody({
  entries,
  enabled,
  filter,
  onOpenEntry,
  onCreateQueryTab,
}: {
  entries: QueryHistoryEntry[];
  enabled: boolean;
  filter: QueryHistoryFilter;
  onOpenEntry: (entry: QueryHistoryEntry) => void;
  onCreateQueryTab: (entry: QueryHistoryEntry) => void;
}) {
  if (!enabled) {
    return (
      <section className="db-panel-muted rounded-2xl border border-dashed p-4">
        <h3 className="db-text-primary text-sm font-medium">History disabled</h3>
        <p className="db-text-muted mt-2 text-sm">
          Enable Query History in Settings to record future executions.
        </p>
      </section>
    );
  }

  if (entries.length === 0) {
    return (
      <section className="db-panel-muted rounded-2xl border border-dashed p-4">
        <h3 className="db-text-primary text-sm font-medium">
          {filter === "all" ? "No query history" : `No ${filter} entries`}
        </h3>
        <p className="db-text-muted mt-2 text-sm">
          Executed queries will appear here automatically.
        </p>
      </section>
    );
  }

  return (
    <ol className="space-y-2">
      {entries.map((entry) => (
        <li key={entry.id}>
          <QueryHistoryListItem
            entry={entry}
            onOpen={() => onOpenEntry(entry)}
            onCreateQueryTab={() => onCreateQueryTab(entry)}
          />
        </li>
      ))}
    </ol>
  );
}

function QueryHistoryListItem({
  entry,
  onOpen,
  onCreateQueryTab,
}: {
  entry: QueryHistoryEntry;
  onOpen: () => void;
  onCreateQueryTab: () => void;
}) {
  const hasRecordedQueryText = entry.query.trim().length > 0;

  return (
    <article
      className="db-panel-muted cursor-pointer rounded-2xl border p-3 transition hover:border-[color:var(--db-accent)] hover:bg-[color:var(--db-surface-hover)]"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`db-status-badge tracking-[0.12em] ${
                entry.status === "success"
                  ? "db-status-success"
                  : "db-status-danger"
              }`}
            >
              {entry.status}
            </span>
            <span className="db-text-muted text-xs">
              {formatTimestamp(entry.executedAt)}
            </span>
          </div>
          <h3 className="db-text-primary mt-2 truncate text-sm font-semibold">
            {entry.connectionName}
          </h3>
          <p className="db-text-muted mt-1 text-xs">
            {databaseLabel(entry.connectionKind)} - {entry.durationMs} ms -{" "}
            {entry.resultSetCount} result set{entry.resultSetCount === 1 ? "" : "s"}
          </p>
        </div>
        <button
          type="button"
          className="db-button-icon db-button-icon-sm shrink-0"
          title={
            hasRecordedQueryText
              ? "New query tab"
              : "Query text was not recorded"
          }
          disabled={!hasRecordedQueryText}
          onClick={(event) => {
            event.stopPropagation();
            if (!hasRecordedQueryText) {
              return;
            }
            onCreateQueryTab();
          }}
        >
          <LuPlus aria-hidden="true" />
          <span className="sr-only">New query tab</span>
        </button>
      </div>

      {!hasRecordedQueryText ? (
        <p className="db-text-muted mt-2 text-xs">
          Query text was not recorded for this entry.
        </p>
      ) : null}

      {entry.rowCounts.length > 0 ? (
        <p className="db-text-secondary mt-2 text-xs">
          Rows: {formatRowCounts(entry.rowCounts)}
        </p>
      ) : null}

      {entry.status === "failure" && entry.errorMessage ? (
        <p className="db-text-muted mt-2 line-clamp-2 text-xs">
          {entry.errorMessage}
        </p>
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

function formatRowCounts(rowCounts: Array<number | null>) {
  return rowCounts
    .map((rowCount) => (rowCount === null ? "n/a" : String(rowCount)))
    .join(", ");
}
