import { useEffect, useState } from "react";

import type {
  AppSettings,
  DatabaseKind,
  QueryExecutionResult,
  QueryResultOutputFormat,
  QueryResultSetData,
} from "../../types";
import { createResultsCommandBridge } from "../../lib/commands/resultsBridge";
import type { ResultsCommandBridge } from "../../lib/commands/types";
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
  onResultsBridgeChange?: (bridge: ResultsCommandBridge | null) => void;
}

export function useResultsPanelController({
  result,
  databaseKind,
  error,
  running,
  settings,
  onRememberDefaultOutputFormat,
  onResultsBridgeChange,
}: UseResultsPanelControllerOptions) {
  const [activeViewId, setActiveViewId] = useState<string>();
  const [labelOverrides, setLabelOverrides] = useState<Record<string, string>>({});
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [selectedFormats, setSelectedFormats] = useState<Record<string, QueryResultOutputFormat>>({});

  useEffect(() => {
    if (!result) {
      setActiveViewId(undefined);
      setLabelOverrides({});
      setEditingTabId(null);
      setSelectedFormats({});
      return;
    }

    if (settings.results.initialActivePane === "logs" && result.logs.length > 0) {
      setActiveViewId("logs");
      setSelectedFormats({});
      return;
    }

    setActiveViewId(result.resultSets[0]?.id ?? (result.logs.length > 0 ? "logs" : undefined));
    setSelectedFormats({});
  }, [result, settings.results.initialActivePane]);

  const hasLogs = result ? result.logs.length > 0 : false;
  const activeResultSet =
    result?.resultSets.find((entry) => entry.id === activeViewId) ?? result?.resultSets[0];
  const activeView: "logs" | "result" = activeViewId === "logs" && hasLogs ? "logs" : "result";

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
      ? selectedFormats[activeResultSet.id] ??
        getDefaultResultOutputFormat(settings, databaseKind)
      : activeResultSet
        ? selectedFormats[activeResultSet.id] ??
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
    editingTabId,
    effectiveFormat,
    exportPayload,
    hasLogs,
    labelOverrides,
    setActiveViewId,
    setEditingTabId,
    shouldShowTabs,
    summary,
    setLabelOverride(tabId: string, value: string | null) {
      setLabelOverrides((current) => {
        const next = { ...current };
        if (value) {
          next[tabId] = value;
        } else {
          delete next[tabId];
        }
        return next;
      });
    },
    selectFormat(format: QueryResultOutputFormat) {
      if (!activeResultSet) {
        return;
      }

      setSelectedFormats((current) => ({
        ...current,
        [activeResultSet.id]: format,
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
