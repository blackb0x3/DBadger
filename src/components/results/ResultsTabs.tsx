import type { QueryResultSet } from "../../types";

interface ResultsTabsProps {
  resultSets: QueryResultSet[];
  hasLogs: boolean;
  activeView: "result" | "logs";
  activeResultSetId?: string;
  labelOverrides: Record<string, string>;
  editingTabId: string | null;
  shouldShowTabs: boolean;
  onSelectView: (viewId: string) => void;
  onStartEditing: (tabId: string) => void;
  onStopEditing: () => void;
  onSetLabelOverride: (tabId: string, value: string | null) => void;
}

export function ResultsTabs({
  resultSets,
  hasLogs,
  activeView,
  activeResultSetId,
  labelOverrides,
  editingTabId,
  shouldShowTabs,
  onSelectView,
  onStartEditing,
  onStopEditing,
  onSetLabelOverride,
}: ResultsTabsProps) {
  if (!shouldShowTabs) {
    return (
      <p className="db-text-muted text-xs font-semibold uppercase tracking-[0.22em]">
        {activeView === "logs"
          ? "Execution logs"
          : resultSets.find((resultSet) => resultSet.id === activeResultSetId)?.label ?? "Results"}
      </p>
    );
  }

  return (
    <>
      {resultSets.map((resultSet) => {
        const isActive = activeView === "result" && activeResultSetId === resultSet.id;
        const displayLabel = labelOverrides[resultSet.id] ?? resultSet.label;

        if (editingTabId === resultSet.id) {
          return (
            <input
              key={resultSet.id}
              className="db-choice-card-selected db-text-accent shrink-0 rounded-full px-3 py-1 text-sm outline-none"
              defaultValue={displayLabel}
              autoFocus
              onBlur={(event) => {
                const value = event.currentTarget.value.trim();
                if (value && value !== resultSet.label) {
                  onSetLabelOverride(resultSet.id, value);
                } else if (value === resultSet.label) {
                  onSetLabelOverride(resultSet.id, null);
                }
                onStopEditing();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") {
                  onStopEditing();
                }
              }}
            />
          );
        }

        return (
          <button
            key={resultSet.id}
            type="button"
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition ${
              isActive
                ? "db-choice-card-selected db-text-accent"
                : "db-choice-card db-text-secondary hover:text-[var(--db-text-primary)]"
            }`}
            onClick={() => onSelectView(resultSet.id)}
            onDoubleClick={() => onStartEditing(resultSet.id)}
          >
            {displayLabel}
          </button>
        );
      })}
      {hasLogs ? (
        <button
          type="button"
          className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition ${
            activeView === "logs"
              ? "db-choice-card-selected db-text-accent"
              : "db-choice-card db-text-secondary hover:text-[var(--db-text-primary)]"
          }`}
          onClick={() => onSelectView("logs")}
        >
          Logs
        </button>
      ) : null}
    </>
  );
}
