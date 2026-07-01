import { useEffect } from "react";
import type {
  AppSettings,
  DatabaseKind,
  QueryExecutionResult,
  QueryResultsUiState,
  QueryResultOutputFormat,
} from "../../types";
import type { ResultsCommandBridge } from "../../lib/commands/types";
import { logger } from "../../lib/logger";
import { LogsView } from "./LogsView";
import { ResultSetBody } from "./ResultSetBody";
import { ResultsHeader } from "./ResultsHeader";
import { useResultsPanelController } from "./useResultsPanelController";

interface ResultsPanelProps {
  result?: QueryExecutionResult;
  resultRenderKey?: string;
  databaseKind?: DatabaseKind;
  error?: string;
  running: boolean;
  showColumnTypes: boolean;
  showRowNumbers: boolean;
  settings: AppSettings;
  onRememberDefaultOutputFormat?: (
    databaseKind: DatabaseKind,
    format: QueryResultOutputFormat,
  ) => void;
  resultsUiState?: QueryResultsUiState;
  onResultsUiStateChange?: (
    value: React.SetStateAction<QueryResultsUiState>,
  ) => void;
  onCancel?: () => void;
  onResultsBridgeChange?: (bridge: ResultsCommandBridge | null) => void;
}

export function ResultsPanel({
  result,
  resultRenderKey,
  databaseKind,
  error,
  running,
  showColumnTypes,
  showRowNumbers,
  settings,
  onRememberDefaultOutputFormat,
  resultsUiState,
  onResultsUiStateChange,
  onCancel,
  onResultsBridgeChange,
}: ResultsPanelProps) {
  const {
    activeResultSet,
    activeView,
    availableFormats,
    editingTabId,
    effectiveFormat,
    exportPayload,
    hasLogs,
    labelOverrides,
    selectFormat,
    setActiveViewId,
    setEditingTabId,
    setLabelOverride,
    shouldShowTabs,
    summary,
  } = useResultsPanelController({
    result,
    databaseKind,
    error,
    running,
    settings,
    onRememberDefaultOutputFormat,
    resultsUiState,
    onResultsUiStateChange,
    onResultsBridgeChange,
  });

  useEffect(() => {
    if (!result) {
      return;
    }

    logger.info("results.render", {
      resultRenderKey,
      databaseKind,
      resultSetCount: result.resultSets.length,
      logCount: result.logs.length,
      executionTimeMs: result.executionTimeMs,
      rowCounts: result.resultSets.map((resultSet) =>
        "rowCount" in resultSet.result ? resultSet.result.rowCount : null,
      ),
    });
  }, [databaseKind, result, resultRenderKey]);

  if (running) {
    return (
      <section className="db-frame flex h-full items-center justify-center">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-[color:var(--db-accent-soft-bg)] border-t-[color:var(--db-accent)]" />
          <p className="db-text-secondary text-sm">Executing query…</p>
          {onCancel ? (
            <button
              type="button"
              className="db-pill-danger rounded-full px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition"
              onClick={onCancel}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="db-frame h-full overflow-auto p-5">
        <div className="db-alert-danger rounded-2xl p-4 text-sm">
          {error}
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="db-frame flex h-full items-center justify-center">
        <p className="db-text-muted max-w-sm text-center text-sm">
          Query results will appear here. SQL results open in a table, document databases
          open in JSON, and graph queries can switch into a node-and-edge view.
        </p>
      </section>
    );
  }

  return (
    <section className="db-frame flex h-full flex-col">
      <ResultsHeader
        resultSets={result.resultSets}
        hasLogs={hasLogs}
        activeView={activeView}
        activeResultSetId={activeResultSet?.id}
        labelOverrides={labelOverrides}
        editingTabId={editingTabId}
        shouldShowTabs={shouldShowTabs}
        availableFormats={availableFormats}
        selectedFormat={effectiveFormat}
        exportPayload={exportPayload}
        executionTimeMs={result.executionTimeMs}
        summary={summary}
        onSelectView={setActiveViewId}
        onStartEditing={setEditingTabId}
        onStopEditing={() => setEditingTabId(null)}
        onSetLabelOverride={setLabelOverride}
        onSelectFormat={activeView === "result" && activeResultSet ? selectFormat : undefined}
      />

      <div className="min-h-0 flex-1">
        {activeView === "logs" ? (
          <LogsView logs={result.logs} />
        ) : activeResultSet ? (
          <ResultSetBody
            key={`${resultRenderKey ?? "standalone"}:${activeResultSet.id}:${effectiveFormat ?? "default"}`}
            resultSet={activeResultSet}
            format={effectiveFormat}
            showColumnTypes={showColumnTypes}
            showRowNumbers={showRowNumbers}
            editorColorScheme={settings.appearance.editorColorScheme}
          />
        ) : (
          <section className="db-frame flex h-full items-center justify-center">
            <p className="db-text-muted text-sm">No result sets were returned.</p>
          </section>
        )}
      </div>
    </section>
  );
}
