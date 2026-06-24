import { startTransition, useCallback } from "react";
import { invokeCancelQuery, invokeExecuteQuery } from "../lib/ipc";
import type {
  AppSettings,
  AppToast,
  ConnectionConfig,
  QueryResultState,
  QueryTab,
} from "../types";
import { extractErrorMessage } from "../types";

export function useQueryExecution(
  activeTab: QueryTab | undefined,
  connections: ConnectionConfig[],
  activeConnectionId: string | undefined,
  settings: AppSettings,
  pushToast: (toast: Omit<AppToast, "id">) => void,
  setResultsByTab: React.Dispatch<
    React.SetStateAction<Record<string, QueryResultState | undefined>>
  >,
  setErrorsByTab: React.Dispatch<
    React.SetStateAction<Record<string, string | undefined>>
  >,
  setRunningTabIds: React.Dispatch<React.SetStateAction<Set<string>>>,
) {
  const runQuery = useCallback(async (query: string) => {
    if (!activeTab) {
      return;
    }

    const connection = connections.find(
      (entry) => entry.id === (activeTab.connectionId ?? activeConnectionId),
    );

    if (!connection) {
      setErrorsByTab((current) => ({
        ...current,
        [activeTab.id]: "Select a connection before running a query.",
      }));
      return;
    }

    if (query.trim().length === 0) {
      setErrorsByTab((current) => ({
        ...current,
        [activeTab.id]:
          "Enter a query or select non-empty text before running.",
      }));
      return;
    }

    setRunningTabIds((current) => new Set(current).add(activeTab.id));
    setErrorsByTab((current) => ({
      ...current,
      [activeTab.id]: undefined,
    }));

    try {
      const result = await invokeExecuteQuery(
        connection,
        query,
        settings.results.rowLimit,
        activeTab.id,
      );

      startTransition(() => {
        setResultsByTab((current) => ({
          ...current,
          [activeTab.id]: {
            databaseKind: connection.kind,
            execution: result,
          },
        }));
      });
    } catch (error) {
      setErrorsByTab((current) => ({
        ...current,
        [activeTab.id]: extractErrorMessage(error),
      }));
    } finally {
      setRunningTabIds((current) => {
        const next = new Set(current);
        next.delete(activeTab.id);
        return next;
      });
    }
  }, [
    activeConnectionId,
    activeTab,
    connections,
    settings.results.rowLimit,
    setErrorsByTab,
    setResultsByTab,
    setRunningTabIds,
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
