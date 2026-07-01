import { useCallback, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { clearCompletionCache } from "../lib/completions";
import { loadConnections, saveConnections } from "../lib/connections";
import { invokeFetchSchema, invokeTestConnection } from "../lib/ipc";
import { logger, redactConnectionMetadata } from "../lib/logger";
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
    logger.info("connections.load.start");
    const loaded = await loadConnections();
    logger.info("connections.load.success", { connectionCount: loaded.length });
    return loaded;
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
      logger.info("connections.save.start", {
        connectionCount: nextConnections.length,
      });
      await saveConnections(nextConnections);
      setConnections(nextConnections);
      logger.info("connections.save.success", {
        connectionCount: nextConnections.length,
      });
    } catch (error) {
      logger.error("connections.save.failed", { error });
      pushToast({
        tone: "error",
        title: "Could not save connections",
        message: extractErrorMessage(error),
      });
      throw error;
    }
  }

  async function handleSaveConnection(connection: ConnectionConfig) {
    logger.info("connection.save.requested", redactConnectionMetadata(connection));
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
    logger.info("connection.delete.requested", { connectionId });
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
    logger.info("connection.test.start", redactConnectionMetadata(connection));
    try {
      const result = await invokeTestConnection(connection);
      logger.info("connection.test.success", {
        ...redactConnectionMetadata(connection),
        success: result.success,
      });
      return result;
    } catch (error) {
      logger.warn("connection.test.failed", {
        ...redactConnectionMetadata(connection),
        error,
      });
      throw error;
    }
  }

  const handleLoadSchema = useCallback(async (
    connection: ConnectionConfig,
    node?: SchemaNode,
  ): Promise<SchemaNode[]> => {
    logger.info("schema.load.start", {
      ...redactConnectionMetadata(connection),
      nodeId: node?.id,
      nodeKind: node?.kind,
    });
    try {
      const nodes = await invokeFetchSchema(connection, node);
      logger.info("schema.load.success", {
        ...redactConnectionMetadata(connection),
        nodeId: node?.id,
        nodeCount: nodes.length,
      });
      return nodes;
    } catch (error) {
      logger.warn("schema.load.failed", {
        ...redactConnectionMetadata(connection),
        nodeId: node?.id,
        nodeKind: node?.kind,
        error,
      });
      throw error;
    }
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
