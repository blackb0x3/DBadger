import { startTransition, useCallback, useRef } from "react";
import { invokeCancelQuery, invokeExecuteQuery } from "../lib/ipc";
import { createInitialResultsUiState } from "../lib/queryWorkspace";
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

  const runQuery = useCallback(async (tabId: string, query: string) => {
    const workspaceTab = workspaceTabs.find((entry) => entry.tab.id === tabId);

    if (!workspaceTab) {
      return;
    }

    const { tab } = workspaceTab;
    const connection = connections.find(
      (entry) => entry.id === (tab.connectionId ?? activeConnectionId),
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
        settings.results.rowLimit,
        tab.id,
      );

      startTransition(() => {
        setWorkspaceTabs((current) =>
          current.map((entry) =>
            entry.tab.id === tab.id &&
            entry.execution.executionId === executionId
              ? {
                  ...entry,
                  execution: {
                    status: "idle",
                    databaseKind: connection.kind,
                    result,
                    error: undefined,
                    executionId: undefined,
                  },
                  resultsUi: createInitialResultsUiState(result, settings),
                }
              : entry,
          ),
        );
      });
    } catch (error) {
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
    } finally {
      setWorkspaceTabs((current) =>
        current.map((entry) =>
          entry.tab.id === tab.id &&
          entry.execution.executionId === executionId
            ? {
                ...entry,
                execution: {
                  ...entry.execution,
                  status: "idle",
                  executionId: undefined,
                },
              }
            : entry,
        ),
      );
    }
  }, [
    activeConnectionId,
    connections,
    settings,
    setWorkspaceTabs,
    workspaceTabs,
  ]);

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
