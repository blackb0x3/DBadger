import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { loadConnections, saveConnections } from "../lib/connections";
import { invokeFetchSchema, invokeTestConnection } from "../lib/ipc";
import { upsertConnection } from "../lib/tabs";
import type { AppToast, ConnectionConfig, ConnectionTestResult, SchemaNode } from "../types";

export function useConnections(_pushToast: (toast: Omit<AppToast, "id">) => void) {
  const [connections, setConnections] = useState<ConnectionConfig[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [activeConnectionId, setActiveConnectionId] = useState<string>();

  const activeConnection = connections.find((entry) => entry.id === activeConnectionId);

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
    await saveConnections(nextConnections);
    setConnections(nextConnections);
  }

  async function handleSaveConnection(connection: ConnectionConfig) {
    const nextConnections = upsertConnection(connections, connection);
    await persistConnections(nextConnections);
    void invoke("clear_connection_pool", { connectionId: connection.id });
    if (!activeConnectionId) {
      setActiveConnectionId(connection.id);
    }
  }

  async function handleDeleteConnection(connectionId: string) {
    const nextConnections = connections.filter((c) => c.id !== connectionId);
    await persistConnections(nextConnections);
    void invoke("clear_connection_pool", { connectionId });
    if (activeConnectionId === connectionId) {
      setActiveConnectionId(nextConnections[0]?.id);
    }
  }

  async function handleTestConnection(connection: ConnectionConfig): Promise<ConnectionTestResult> {
    return invokeTestConnection(connection);
  }

  async function handleLoadSchema(connection: ConnectionConfig, node?: SchemaNode): Promise<SchemaNode[]> {
    return invokeFetchSchema(connection, node);
  }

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
