import { useCallback, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { clearCompletionCache } from "../lib/completions";
import { loadConnections, saveConnections } from "../lib/connections";
import { invokeFetchSchema, invokeTestConnection } from "../lib/ipc";
import { logger, redactConnectionMetadata } from "../lib/logger";
import { makeSchemaNodeKey } from "../lib/schemaTree";
import { upsertConnection } from "../lib/tabs";
import type { AppToast, ConnectionConfig, ConnectionTestResult, SchemaNode } from "../types";
import { extractErrorMessage } from "../types";

interface SchemaCacheEntry {
  connectionId: string;
  promise: Promise<SchemaNode[]>;
  nodes?: SchemaNode[];
}

export function useConnections(pushToast: (toast: Omit<AppToast, "id">) => void) {
  const [connections, setConnections] = useState<ConnectionConfig[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [activeConnectionId, setActiveConnectionId] = useState<string>();
  const schemaCacheRef = useRef(new Map<string, SchemaCacheEntry>());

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
    invalidateSchemaCache(connection.id);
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
    invalidateSchemaCache(connectionId);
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
    const cacheKey = makeSchemaCacheKey(connection, node);
    const cached = schemaCacheRef.current.get(cacheKey);

    if (cached?.nodes) {
      return cached.nodes;
    }

    if (cached) {
      return cached.promise;
    }

    const promise = loadSchemaWithoutCache(connection, node, cacheKey);
    schemaCacheRef.current.set(cacheKey, {
      connectionId: connection.id,
      promise,
    });
    return promise;
  }, []);

  const invalidateSchemaCache = useCallback((connectionId: string) => {
    for (const [key, entry] of schemaCacheRef.current) {
      if (entry.connectionId === connectionId) {
        schemaCacheRef.current.delete(key);
      }
    }
  }, []);

  async function loadSchemaWithoutCache(
    connection: ConnectionConfig,
    node: SchemaNode | undefined,
    cacheKey: string,
  ): Promise<SchemaNode[]> {
    const log = node ? logger.debug : logger.info;
    log("schema.load.start", {
      ...redactConnectionMetadata(connection),
      nodeId: node?.id,
      nodeKind: node?.kind,
    });
    try {
      const nodes = await invokeFetchSchema(connection, node);
      log("schema.load.success", {
        ...redactConnectionMetadata(connection),
        nodeId: node?.id,
        nodeCount: nodes.length,
      });
      schemaCacheRef.current.set(cacheKey, {
        connectionId: connection.id,
        promise: Promise.resolve(nodes),
        nodes,
      });
      return nodes;
    } catch (error) {
      schemaCacheRef.current.delete(cacheKey);
      logger.warn("schema.load.failed", {
        ...redactConnectionMetadata(connection),
        nodeId: node?.id,
        nodeKind: node?.kind,
        error,
      });
      throw error;
    }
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
    invalidateSchemaCache,
  };
}

function makeSchemaCacheKey(connection: ConnectionConfig, node?: SchemaNode) {
  return [
    connection.id,
    JSON.stringify(connection),
    makeSchemaNodeKey(connection.id, node),
  ].join("\u0000");
}
