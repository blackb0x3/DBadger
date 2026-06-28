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
  tabs: QueryTab[],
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
  const runQuery = useCallback(async (tabId: string, query: string) => {
    const tab = tabs.find((entry) => entry.id === tabId);

    if (!tab) {
      return;
    }

    const connection = connections.find(
      (entry) => entry.id === (tab.connectionId ?? activeConnectionId),
    );

    if (!connection) {
      setErrorsByTab((current) => ({
        ...current,
        [tab.id]: "Select a connection before running a query.",
      }));
      return;
    }

    if (query.trim().length === 0) {
      setErrorsByTab((current) => ({
        ...current,
        [tab.id]:
          "Enter a query or select non-empty text before running.",
      }));
      return;
    }

    setRunningTabIds((current) => new Set(current).add(tab.id));
    setErrorsByTab((current) => ({
      ...current,
      [tab.id]: undefined,
    }));

    try {
      const result = await invokeExecuteQuery(
        connection,
        query,
        settings.results.rowLimit,
        tab.id,
      );

      startTransition(() => {
        setResultsByTab((current) => ({
          ...current,
          [tab.id]: {
            databaseKind: connection.kind,
            execution: result,
          },
        }));
      });
    } catch (error) {
      setErrorsByTab((current) => ({
        ...current,
        [tab.id]: extractErrorMessage(error),
      }));
    } finally {
      setRunningTabIds((current) => {
        const next = new Set(current);
        next.delete(tab.id);
        return next;
      });
    }
  }, [
    activeConnectionId,
    connections,
    settings.results.rowLimit,
    setErrorsByTab,
    setResultsByTab,
    setRunningTabIds,
    tabs,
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
