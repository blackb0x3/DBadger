import { useCallback, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { clearCompletionCache } from "../lib/completions";
import { loadConnections, saveConnections } from "../lib/connections";
import { invokeFetchSchema, invokeTestConnection } from "../lib/ipc";
import { upsertConnection } from "../lib/tabs";
import type { AppToast, ConnectionConfig, ConnectionTestResult, SchemaNode } from "../types";
import { extractErrorMessage } from "../types";

export function useConnections(pushToast: (toast: Omit<AppToast, "id">) => void) {
  const [connections, setConnections] = useState<ConnectionConfig[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [activeConnectionId, setActiveConnectionId] = useState<string>();

  const activeConnection = useMemo(
    () => connections.find((entry) => entry.id === activeConnectionId),
    [connections, activeConnectionId],
  );

  async function initConnections(): Promise<ConnectionConfig[]> {
    return loadConnections();
  }

  function applyConnections(loaded: ConnectionConfig[]) {
    setConnections(loaded);
    setActiveConnectionId(loaded[0]?.id);
    setLoadingConnections(false);
  }

  function finishLoading() {
    setLoadingConnections(false);
  }

  async function persistConnections(nextConnections: ConnectionConfig[]) {
    try {
      await saveConnections(nextConnections);
      setConnections(nextConnections);
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Could not save connections",
        message: extractErrorMessage(error),
      });
      throw error;
    }
  }

  async function handleSaveConnection(connection: ConnectionConfig) {
    const nextConnections = upsertConnection(connections, connection);
    try {
      await persistConnections(nextConnections);
    } catch {
      return;
    }
    void invoke("clear_connection_pool", { connectionId: connection.id });
    clearCompletionCache(connection.id);
    if (!activeConnectionId) {
      setActiveConnectionId(connection.id);
    }
  }

  async function handleDeleteConnection(connectionId: string) {
    const nextConnections = connections.filter((c) => c.id !== connectionId);
    try {
      await persistConnections(nextConnections);
    } catch {
      return;
    }
    void invoke("clear_connection_pool", { connectionId });
    clearCompletionCache(connectionId);
    if (activeConnectionId === connectionId) {
      setActiveConnectionId(nextConnections[0]?.id);
    }
  }

  async function handleTestConnection(connection: ConnectionConfig): Promise<ConnectionTestResult> {
    return invokeTestConnection(connection);
  }

  const handleLoadSchema = useCallback(async (
    connection: ConnectionConfig,
    node?: SchemaNode,
  ): Promise<SchemaNode[]> => {
    return invokeFetchSchema(connection, node);
  }, []);

  return {
    connections,
    loadingConnections,
    activeConnectionId,
    activeConnection,
    setActiveConnectionId,
    initConnections,
    applyConnections,
    finishLoading,
    handleSaveConnection,
    handleDeleteConnection,
    handleTestConnection,
    handleLoadSchema,
  };
}
