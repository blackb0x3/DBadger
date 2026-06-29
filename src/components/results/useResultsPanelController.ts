import { useCallback, useEffect, useState } from "react";

import type {
  AppSettings,
  DatabaseKind,
  QueryExecutionResult,
  QueryResultsUiState,
  QueryResultOutputFormat,
  QueryResultSetData,
} from "../../types";
import { createResultsCommandBridge } from "../../lib/commands/resultsBridge";
import type { ResultsCommandBridge } from "../../lib/commands/types";
import {
  createDefaultResultsUiState,
  createInitialResultsUiState,
} from "../../lib/queryWorkspace";
import {
  getAvailableResultOutputFormats,
  getDefaultResultOutputFormat,
  resolveResultOutputFormat,
} from "../../lib/resultFormats";
import { getResultExportPayload } from "../../lib/resultExport";

interface UseResultsPanelControllerOptions {
  result?: QueryExecutionResult;
  databaseKind?: DatabaseKind;
  error?: string;
  running: boolean;
  settings: AppSettings;
  onRememberDefaultOutputFormat?: (
    databaseKind: DatabaseKind,
    format: QueryResultOutputFormat,
  ) => void;
  resultsUiState?: QueryResultsUiState;
  onResultsUiStateChange?: (
    value: React.SetStateAction<QueryResultsUiState>,
  ) => void;
  onResultsBridgeChange?: (bridge: ResultsCommandBridge | null) => void;
}

export function useResultsPanelController({
  result,
  databaseKind,
  error,
  running,
  settings,
  onRememberDefaultOutputFormat,
  resultsUiState,
  onResultsUiStateChange,
  onResultsBridgeChange,
}: UseResultsPanelControllerOptions) {
  const [internalResultsUiState, setInternalResultsUiState] =
    useState<QueryResultsUiState>(() => createDefaultResultsUiState());
  const isControlled = Boolean(resultsUiState && onResultsUiStateChange);
  const resolvedResultsUiState = resultsUiState ?? internalResultsUiState;
  const setResultsUiState = useCallback((
    value: React.SetStateAction<QueryResultsUiState>,
  ) => {
    if (resultsUiState && onResultsUiStateChange) {
      onResultsUiStateChange(value);
      return;
    }

    setInternalResultsUiState(value);
  }, [onResultsUiStateChange, resultsUiState]);

  useEffect(() => {
    if (isControlled) {
      return;
    }

    if (!result) {
      setInternalResultsUiState(createDefaultResultsUiState());
      return;
    }

    setInternalResultsUiState(createInitialResultsUiState(result, settings));
  }, [isControlled, result, settings]);

  const hasLogs = result ? result.logs.length > 0 : false;
  const activeResultSet =
    result?.resultSets.find((entry) => entry.id === resolvedResultsUiState.activeViewId) ??
    result?.resultSets[0];
  const activeView: "logs" | "result" =
    resolvedResultsUiState.activeViewId === "logs" && hasLogs ? "logs" : "result";

  useEffect(() => {
    if (!onResultsBridgeChange) {
      return;
    }

    if (!result || running || error || activeView !== "result" || !activeResultSet) {
      onResultsBridgeChange(null);
      return;
    }

    onResultsBridgeChange(
      createResultsCommandBridge({
        getActiveResultSet: () => activeResultSet,
      }),
    );
  }, [
    activeResultSet,
    activeView,
    error,
    onResultsBridgeChange,
    result,
    running,
  ]);

  const shouldShowTabs = result ? result.resultSets.length > 1 || hasLogs : false;
  const availableFormats =
    activeView === "result" && activeResultSet
      ? getAvailableResultOutputFormats(activeResultSet)
      : [];
  const preferredFormat =
    activeResultSet && databaseKind
      ? resolvedResultsUiState.selectedFormats[activeResultSet.id] ??
        getDefaultResultOutputFormat(settings, databaseKind)
      : activeResultSet
        ? resolvedResultsUiState.selectedFormats[activeResultSet.id] ??
          (getAvailableResultOutputFormats(activeResultSet)[0] ?? "json")
        : undefined;
  const effectiveFormat =
    activeView === "result" && activeResultSet && preferredFormat
      ? resolveResultOutputFormat({
          preferredFormat,
          resultSet: activeResultSet,
        })
      : null;
  const exportPayload =
    activeView === "result" && activeResultSet
      ? getResultExportPayload(activeResultSet)
      : null;
  const summary =
    activeView === "result" && activeResultSet
      ? getResultSummary(activeResultSet.result)
      : undefined;

  return {
    activeResultSet,
    activeView,
    availableFormats,
    editingTabId: resolvedResultsUiState.editingTabId,
    effectiveFormat,
    exportPayload,
    hasLogs,
    labelOverrides: resolvedResultsUiState.labelOverrides,
    setActiveViewId(activeViewId: string) {
      setResultsUiState((current) => ({ ...current, activeViewId }));
    },
    setEditingTabId(editingTabId: string | null) {
      setResultsUiState((current) => ({ ...current, editingTabId }));
    },
    shouldShowTabs,
    summary,
    setLabelOverride(tabId: string, value: string | null) {
      setResultsUiState((current) => {
        const labelOverrides = { ...current.labelOverrides };
        if (value) {
          labelOverrides[tabId] = value;
        } else {
          delete labelOverrides[tabId];
        }
        return { ...current, labelOverrides };
      });
    },
    selectFormat(format: QueryResultOutputFormat) {
      if (!activeResultSet) {
        return;
      }

      setResultsUiState((current) => ({
        ...current,
        selectedFormats: {
          ...current.selectedFormats,
          [activeResultSet.id]: format,
        },
      }));

      if (
        settings.results.rememberLastOutputFormat &&
        databaseKind &&
        onRememberDefaultOutputFormat
      ) {
        onRememberDefaultOutputFormat(databaseKind, format);
      }
    },
  };
}

function getResultSummary(result: QueryResultSetData) {
  switch (result.kind) {
    case "table":
      return { rows: result.rowCount };
    case "documents":
      return result.summary ?? { rows: result.rowCount };
    case "message":
      return result.summary;
  }
}
