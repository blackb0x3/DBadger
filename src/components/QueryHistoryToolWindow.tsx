import { useMemo, useState } from "react";
import { LuExternalLink, LuPlay, LuTrash2 } from "react-icons/lu";

import { databaseLabel } from "../lib/query";
import type { QueryHistoryEntry, QueryHistoryStatus } from "../types";

type QueryHistoryFilter = "all" | QueryHistoryStatus;

export interface QueryHistoryToolWindowProps {
  entries: QueryHistoryEntry[];
  enabled: boolean;
  canRerun: (entry: QueryHistoryEntry) => boolean;
  canOpenSource: (entry: QueryHistoryEntry) => boolean;
  onClear: () => void;
  onRerun: (entry: QueryHistoryEntry) => void;
  onOpenSource: (entry: QueryHistoryEntry) => void;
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
  canRerun,
  canOpenSource,
  onClear,
  onRerun,
  onOpenSource,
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
        <div className="db-panel-muted inline-flex rounded-xl border p-0.5">
          {FILTERS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`rounded-lg px-2.5 py-1 text-xs transition ${
                filter === entry.id
                  ? "bg-[color:var(--db-surface-selected)] text-[color:var(--db-text-primary)]"
                  : "db-text-secondary hover:bg-[color:var(--db-surface-hover)]"
              }`}
              onClick={() => setFilter(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="db-button-secondary inline-flex items-center gap-1.5"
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
          canRerun={canRerun}
          canOpenSource={canOpenSource}
          onRerun={onRerun}
          onOpenSource={onOpenSource}
        />
      </div>
    </section>
  );
}

function QueryHistoryBody({
  entries,
  enabled,
  filter,
  canRerun,
  canOpenSource,
  onRerun,
  onOpenSource,
}: {
  entries: QueryHistoryEntry[];
  enabled: boolean;
  filter: QueryHistoryFilter;
  canRerun: (entry: QueryHistoryEntry) => boolean;
  canOpenSource: (entry: QueryHistoryEntry) => boolean;
  onRerun: (entry: QueryHistoryEntry) => void;
  onOpenSource: (entry: QueryHistoryEntry) => void;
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
            canRerun={canRerun(entry)}
            canOpenSource={canOpenSource(entry)}
            onRerun={() => onRerun(entry)}
            onOpenSource={() => onOpenSource(entry)}
          />
        </li>
      ))}
    </ol>
  );
}

function QueryHistoryListItem({
  entry,
  canRerun,
  canOpenSource,
  onRerun,
  onOpenSource,
}: {
  entry: QueryHistoryEntry;
  canRerun: boolean;
  canOpenSource: boolean;
  onRerun: () => void;
  onOpenSource: () => void;
}) {
  return (
    <article className="db-panel-muted rounded-2xl border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                entry.status === "success"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-rose-500/15 text-rose-300"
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
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className="db-text-secondary rounded-lg p-1.5 transition hover:bg-[color:var(--db-surface-hover)] hover:text-[color:var(--db-text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            disabled={!canOpenSource}
            title="Open source"
            onClick={onOpenSource}
          >
            <LuExternalLink aria-hidden="true" />
            <span className="sr-only">Open source</span>
          </button>
          <button
            type="button"
            className="db-text-secondary rounded-lg p-1.5 transition hover:bg-[color:var(--db-surface-hover)] hover:text-[color:var(--db-text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            disabled={!canRerun}
            title="Rerun query"
            onClick={onRerun}
          >
            <LuPlay aria-hidden="true" />
            <span className="sr-only">Rerun query</span>
          </button>
        </div>
      </div>

      {entry.rowCounts.length > 0 ? (
        <p className="db-text-secondary mt-2 text-xs">
          Rows: {formatRowCounts(entry.rowCounts)}
        </p>
      ) : null}

      {entry.preview ? (
        <pre className="db-panel-soft db-text-secondary mt-2 max-h-24 overflow-auto rounded-xl border p-2 text-xs">
          {entry.preview}
        </pre>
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
