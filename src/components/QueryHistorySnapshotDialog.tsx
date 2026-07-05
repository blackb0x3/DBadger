import { ResultsPanel } from "./ResultsPanel";
import { databaseLabel } from "../lib/query";
import type { AppSettings, QueryHistoryEntry } from "../types";

interface QueryHistorySnapshotDialogProps {
  open: boolean;
  entry: QueryHistoryEntry | null;
  settings: AppSettings;
  onClose: () => void;
}

const TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "medium",
});

export function QueryHistorySnapshotDialog({
  open,
  entry,
  settings,
  onClose,
}: QueryHistorySnapshotDialogProps) {
  if (!open || !entry) {
    return null;
  }

  return (
    <div className="db-overlay fixed inset-0 z-50 flex p-[128px] backdrop-blur-sm">
      <div
        className="db-panel flex h-full w-full flex-col rounded-2xl border p-3 shadow-[var(--db-shadow-strong)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="query-history-snapshot-title"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
              Query History
            </p>
            <h2
              id="query-history-snapshot-title"
              className="db-text-primary mt-1 truncate font-display text-xl"
            >
              {entry.connectionName}
            </h2>
            <p className="db-text-secondary mt-1 text-sm">
              {databaseLabel(entry.connectionKind)} - {formatTimestamp(entry.executedAt)} -{" "}
              {entry.durationMs} ms
            </p>
          </div>
          <button
            type="button"
            className="db-button-secondary shrink-0"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="mt-3 grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]">
          <section className="flex min-h-0 flex-col">
            <h3 className="db-text-primary text-sm font-semibold">Executed Query</h3>
            <pre className="db-panel-soft db-text-secondary mt-2 min-h-0 flex-1 overflow-auto rounded-2xl border p-3 text-xs leading-5">
              {entry.query.trim().length > 0
                ? entry.query
                : "Query text was not recorded for this entry."}
            </pre>
          </section>

          <section className="flex min-h-0 flex-col">
            <h3 className="db-text-primary text-sm font-semibold">Results</h3>
            <div className="mt-2 min-h-0 flex-1 overflow-hidden rounded-2xl">
              {entry.result ? (
                <ResultsPanel
                  result={entry.result}
                  resultRenderKey={entry.id}
                  databaseKind={entry.connectionKind}
                  running={false}
                  showColumnTypes={settings.results.showColumnTypes}
                  showRowNumbers={settings.results.showRowNumbers}
                  settings={settings}
                />
              ) : entry.status === "success" ? (
                <div className="db-frame h-full overflow-auto p-5">
                  <div className="db-panel-muted rounded-2xl border border-dashed p-4 text-sm db-text-muted">
                    No result snapshot was recorded for this entry.
                  </div>
                </div>
              ) : (
                <div className="db-frame h-full overflow-auto p-5">
                  <div className="db-alert-danger rounded-2xl p-4 text-sm">
                    {entry.errorMessage ?? "Query execution failed."}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function formatTimestamp(value: string) {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp)
    ? value
    : TIME_FORMATTER.format(new Date(timestamp));
}
