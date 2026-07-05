import { useCallback, useRef } from "react";
import {
  invokeCancelQuery,
  invokeExecuteQuery,
  invokeGetSecretVariable,
} from "../lib/ipc";
import { logger, redactConnectionMetadata } from "../lib/logger";
import { createQueryHistoryEntry } from "../lib/queryHistory";
import { createInitialResultsUiState } from "../lib/queryWorkspace";
import { resolveQueryVariables } from "../lib/variables";
import type {
  AppSettings,
  AppToast,
  ConnectionConfig,
  QueryHistoryEntry,
  QueryWorkspaceTab,
  StoredVariable,
} from "../types";
import { extractErrorMessage } from "../types";

export function useQueryExecution(
  workspaceTabs: QueryWorkspaceTab[],
  connections: ConnectionConfig[],
  activeConnectionId: string | undefined,
  settings: AppSettings,
  pushToast: (toast: Omit<AppToast, "id">) => void,
  setWorkspaceTabs: React.Dispatch<React.SetStateAction<QueryWorkspaceTab[]>>,
  onQueryHistoryEntry?: (entry: QueryHistoryEntry) => void,
  variables?: {
    appVariables: StoredVariable[];
    projectVariables: StoredVariable[];
    sessionVariables: StoredVariable[];
    onMissingParameters?: () => void;
  },
) {
  const executionSequenceRef = useRef(0);
  const workspaceTabsRef = useRef(workspaceTabs);
  const connectionsRef = useRef(connections);
  const activeConnectionIdRef = useRef(activeConnectionId);
  const settingsRef = useRef(settings);
  const variablesRef = useRef(variables);

  workspaceTabsRef.current = workspaceTabs;
  connectionsRef.current = connections;
  activeConnectionIdRef.current = activeConnectionId;
  settingsRef.current = settings;
  variablesRef.current = variables;

  // Command/editor handlers can outlive the render that created them; resolve
  // the tab workspace at execution time so newly-created tabs are visible.
  const runQuery = useCallback(async (tabId: string, query: string) => {
    const workspaceTab = workspaceTabsRef.current.find(
      (entry) => entry.tab.id === tabId,
    );

    if (!workspaceTab) {
      return;
    }

    const { tab } = workspaceTab;
    const settingsSnapshot = settingsRef.current;
    const connection = connectionsRef.current.find(
      (entry) => entry.id === (tab.connectionId ?? activeConnectionIdRef.current),
    );

    if (!connection) {
      setWorkspaceTabs((current) =>
        current.map((entry) =>
          entry.tab.id === tab.id
            ? {
                ...entry,
                execution: {
                  ...entry.execution,
                  status: "idle",
                  error: "Select a connection before running a query.",
                  executionId: undefined,
                },
              }
            : entry,
        ),
      );
      return;
    }

    if (query.trim().length === 0) {
      setWorkspaceTabs((current) =>
        current.map((entry) =>
          entry.tab.id === tab.id
            ? {
                ...entry,
                execution: {
                  ...entry.execution,
                  status: "idle",
                  error: "Enter a query or select non-empty text before running.",
                  executionId: undefined,
                },
              }
            : entry,
        ),
      );
      return;
    }

    executionSequenceRef.current += 1;
    const executionId = `${tab.id}:${executionSequenceRef.current}`;
    const startedAtMs = performance.now();
    let resolvedParameters;
    let executableQuery: string;
    try {
      const variablesSnapshot = variablesRef.current;
      const resolved = await resolveQueryVariables({
        query,
        databaseKind: connection.kind,
        appVariables: variablesSnapshot?.appVariables ?? [],
        projectVariables: variablesSnapshot?.projectVariables ?? [],
        tabVariables: tab.variables ?? [],
        sessionVariables: variablesSnapshot?.sessionVariables ?? [],
        getSecretValue: invokeGetSecretVariable,
      });

      if (resolved.missing.length > 0) {
        variablesSnapshot?.onMissingParameters?.();
        const missingNames = resolved.missing.map((entry) => entry.parameter.name);
        logger.warn("query.parameters.missing", {
          tabId: tab.id,
          queryLength: query.length,
          missingParameterCount: missingNames.length,
          parameterCount: resolved.detected.length,
          secretCount: resolved.secretCount,
          ...redactConnectionMetadata(connection),
        });
        setWorkspaceTabs((current) =>
          current.map((entry) =>
            entry.tab.id === tab.id
              ? {
                  ...entry,
                  execution: {
                    ...entry.execution,
                    status: "idle",
                    error: `Missing query parameters: ${missingNames.join(", ")}`,
                    executionId: undefined,
                  },
                }
              : entry,
          ),
        );
        return;
      }

      executableQuery = resolved.query;
      resolvedParameters = resolved.parameters;
      logger.info("query.parameters.resolved", {
        tabId: tab.id,
        queryLength: query.length,
        parameterCount: resolved.parameterCount,
        secretCount: resolved.secretCount,
        ...redactConnectionMetadata(connection),
      });
    } catch (error) {
      const errorMessage = extractErrorMessage(error);
      logger.warn("query.parameters.failed", {
        tabId: tab.id,
        queryLength: query.length,
        ...redactConnectionMetadata(connection),
        error,
      });
      setWorkspaceTabs((current) =>
        current.map((entry) =>
          entry.tab.id === tab.id
            ? {
                ...entry,
                execution: {
                  ...entry.execution,
                  status: "idle",
                  error: errorMessage,
                  executionId: undefined,
                },
              }
            : entry,
        ),
      );
      return;
    }

    logger.info("query.execute.start", {
      tabId: tab.id,
      queryLength: query.length,
      rowLimit: settingsSnapshot.results.rowLimit,
      ...redactConnectionMetadata(connection),
    });

    setWorkspaceTabs((current) =>
      current.map((entry) =>
        entry.tab.id === tab.id
          ? {
              ...entry,
              execution: {
                ...entry.execution,
                status: "running",
                error: undefined,
                executionId,
              },
            }
          : entry,
      ),
    );

    try {
      const result = await invokeExecuteQuery(
        connection,
        executableQuery,
        settingsSnapshot.results.rowLimit,
        tab.id,
        resolvedParameters,
      );
      logger.info("query.execute.success", {
        tabId: tab.id,
        executionId,
        executionTimeMs: result.executionTimeMs,
        resultSetCount: result.resultSets.length,
        rowCounts: result.resultSets.map((resultSet) =>
          "rowCount" in resultSet.result ? resultSet.result.rowCount : null,
        ),
        ...redactConnectionMetadata(connection),
      });
      if (settingsSnapshot.queryHistory.enabled) {
        onQueryHistoryEntry?.(
          createQueryHistoryEntry({
            connection,
            query,
            status: "success",
            durationMs: result.executionTimeMs,
            result,
            settings: settingsSnapshot.queryHistory,
          }),
        );
      }

      setWorkspaceTabs((current) =>
        current.map((entry) => {
          if (
            entry.tab.id === tab.id &&
            entry.execution.executionId === executionId
          ) {
            return {
                ...entry,
                execution: {
                  status: "idle",
                  databaseKind: connection.kind,
                  result,
                  resultKey: executionId,
                  error: undefined,
                  executionId: undefined,
                },
                resultsUi: createInitialResultsUiState(result, settingsSnapshot),
              };
          }

          return entry;
        }),
      );
    } catch (error) {
      const errorMessage = extractErrorMessage(error);
      logger.error("query.execute.failed", {
        tabId: tab.id,
        executionId,
        queryLength: query.length,
        ...redactConnectionMetadata(connection),
        error,
      });
      if (
        settingsSnapshot.queryHistory.enabled &&
        settingsSnapshot.queryHistory.recordFailedQueries
      ) {
        onQueryHistoryEntry?.(
          createQueryHistoryEntry({
            connection,
            query,
            status: "failure",
            durationMs: performance.now() - startedAtMs,
            errorMessage,
            settings: settingsSnapshot.queryHistory,
          }),
        );
      }
      setWorkspaceTabs((current) =>
        current.map((entry) =>
          entry.tab.id === tab.id &&
          entry.execution.executionId === executionId
            ? {
                ...entry,
                execution: {
                  ...entry.execution,
                  status: "idle",
                  error: errorMessage,
                  executionId: undefined,
                },
              }
            : entry,
        ),
      );
    }
  }, [onQueryHistoryEntry, setWorkspaceTabs]);

  const cancelQuery = useCallback(async (tabId: string) => {
    try {
      logger.info("query.cancel.requested", { tabId });
      await invokeCancelQuery(tabId);
      logger.info("query.cancel.sent", { tabId });
    } catch {
      // Best-effort: query may have already finished
    }
  }, []);

  // Unused — present to satisfy the unused-variable lint for pushToast
  void pushToast;

  return { runQuery, cancelQuery };
}
