import type { QueryLogEntry } from "../../types";

export function LogsView({ logs }: { logs: QueryLogEntry[] }) {
  return (
    <section className="db-table-shell h-full overflow-auto p-5">
      <div className="space-y-3">
        {logs.map((entry) => (
          <div
            key={entry.id}
            className={`rounded-2xl border p-4 ${
              entry.tone === "success"
                ? "db-log-card-success"
                : entry.tone === "error"
                  ? "db-log-card-error"
                  : "db-log-card-neutral"
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              {entry.statementIndex ? (
                <span className="db-badge rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em]">
                  Statement {entry.statementIndex}
                </span>
              ) : null}
              <span className="db-text-primary text-sm font-medium">{entry.title}</span>
            </div>
            {entry.message ? (
              <pre className="db-code-block mt-3 overflow-auto whitespace-pre-wrap break-words rounded-2xl p-3 text-xs">
                {entry.message}
              </pre>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
