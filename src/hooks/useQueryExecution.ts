import { useCallback, useRef } from "react";
import { invokeCancelQuery, invokeExecuteQuery } from "../lib/ipc";
import { createInitialResultsUiState } from "../lib/queryWorkspace";
import { debugQueryState } from "../lib/queryDebug";
import type {
  AppSettings,
  AppToast,
  ConnectionConfig,
  QueryWorkspaceTab,
} from "../types";
import { extractErrorMessage } from "../types";

export function useQueryExecution(
  workspaceTabs: QueryWorkspaceTab[],
  connections: ConnectionConfig[],
  activeConnectionId: string | undefined,
  settings: AppSettings,
  pushToast: (toast: Omit<AppToast, "id">) => void,
  setWorkspaceTabs: React.Dispatch<React.SetStateAction<QueryWorkspaceTab[]>>,
) {
  const executionSequenceRef = useRef(0);
  const workspaceTabsRef = useRef(workspaceTabs);
  const connectionsRef = useRef(connections);
  const activeConnectionIdRef = useRef(activeConnectionId);
  const settingsRef = useRef(settings);

  workspaceTabsRef.current = workspaceTabs;
  connectionsRef.current = connections;
  activeConnectionIdRef.current = activeConnectionId;
  settingsRef.current = settings;

  // Command/editor handlers can outlive the render that created them; resolve
  // the tab workspace at execution time so newly-created tabs are visible.
  const runQuery = useCallback(async (tabId: string, query: string) => {
    const workspaceTab = workspaceTabsRef.current.find(
      (entry) => entry.tab.id === tabId,
    );

    if (!workspaceTab) {
      debugQueryState("execute.missing-workspace", {
        tabId,
        workspaceIds: workspaceTabsRef.current.map((entry) => entry.tab.id),
      });
      return;
    }

    const { tab } = workspaceTab;
    const settingsSnapshot = settingsRef.current;
    const connection = connectionsRef.current.find(
      (entry) => entry.id === (tab.connectionId ?? activeConnectionIdRef.current),
    );

    if (!connection) {
      debugQueryState("execute.missing-connection", {
        tabId: tab.id,
        tabConnectionId: tab.connectionId,
        activeConnectionId: activeConnectionIdRef.current,
        connectionIds: connectionsRef.current.map((entry) => entry.id),
      });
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
      debugQueryState("execute.empty-query", { tabId: tab.id });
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
    debugQueryState("execute.start", {
      tabId: tab.id,
      executionId,
      connectionId: connection.id,
      rowLimit: settingsSnapshot.results.rowLimit,
      query,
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
        query,
        settingsSnapshot.results.rowLimit,
        tab.id,
      );

      setWorkspaceTabs((current) =>
        current.map((entry) => {
          if (
            entry.tab.id === tab.id &&
            entry.execution.executionId === executionId
          ) {
            debugQueryState("execute.commit", {
              tabId: tab.id,
              executionId,
            });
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

          if (entry.tab.id === tab.id) {
            debugQueryState("execute.stale-completion", {
              tabId: tab.id,
              executionId,
              currentExecutionId: entry.execution.executionId,
              status: entry.execution.status,
            });
          }

          return entry;
        }),
      );
      debugQueryState("execute.success", {
        tabId: tab.id,
        executionId,
        resultSetIds: result.resultSets.map((entry) => entry.id),
        rowCounts: result.resultSets.map((entry) =>
          "rowCount" in entry.result ? entry.result.rowCount : undefined,
        ),
        logs: result.logs.length,
      });
    } catch (error) {
      debugQueryState("execute.error", {
        tabId: tab.id,
        executionId,
        message: extractErrorMessage(error),
      });
      setWorkspaceTabs((current) =>
        current.map((entry) =>
          entry.tab.id === tab.id &&
          entry.execution.executionId === executionId
            ? {
                ...entry,
                execution: {
                  ...entry.execution,
                  status: "idle",
                  error: extractErrorMessage(error),
                  executionId: undefined,
                },
              }
            : entry,
        ),
      );
    }
  }, [setWorkspaceTabs]);

  const cancelQuery = useCallback(async (tabId: string) => {
    try {
      await invokeCancelQuery(tabId);
    } catch {
      // Best-effort: query may have already finished
    }
  }, []);

  // Unused — present to satisfy the unused-variable lint for pushToast
  void pushToast;

  return { runQuery, cancelQuery };
}
