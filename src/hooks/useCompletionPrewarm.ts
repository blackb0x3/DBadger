import { useLayoutEffect, useRef, useState } from "react";

import {
  clearConnectionContext,
  fetchCompletionEntities,
  setCompletionEntities,
  setConnectionContext,
} from "../lib/completions";
import type { ConnectionConfig, SchemaNode } from "../types";

interface UseCompletionPrewarmOptions {
  connection?: ConnectionConfig;
  onLoadSchema: (connection: ConnectionConfig, node?: SchemaNode) => Promise<SchemaNode[]>;
  contextKey?: string;
  configureConnectionContext?: boolean;
  clearContextOnMissingConnection?: boolean;
  onError?: (error: unknown) => void;
}

export interface CompletionPrewarmState {
  status: "idle" | "loading" | "ready" | "error";
  entityCount: number;
  connectionId?: string;
}

export function useCompletionPrewarm({
  connection,
  onLoadSchema,
  contextKey = connection?.id,
  configureConnectionContext = false,
  clearContextOnMissingConnection = false,
  onError,
}: UseCompletionPrewarmOptions) {
  const [state, setState] = useState<CompletionPrewarmState>({
    status: "idle",
    entityCount: 0,
  });
  const latestOptionsRef = useRef({
    connection,
    onLoadSchema,
    contextKey,
    configureConnectionContext,
    clearContextOnMissingConnection,
    onError,
  });

  latestOptionsRef.current = {
    connection,
    onLoadSchema,
    contextKey,
    configureConnectionContext,
    clearContextOnMissingConnection,
    onError,
  };

  useLayoutEffect(() => {
    let cancelled = false;
    const options = latestOptionsRef.current;

    if (!options.connection) {
      if (options.clearContextOnMissingConnection) {
        clearConnectionContext();
      }
      setState({ status: "idle", entityCount: 0 });
      return;
    }

    setState({
      status: "loading",
      entityCount: 0,
      connectionId: options.connection.id,
    });

    if (options.configureConnectionContext) {
      setConnectionContext(options.connection, options.onLoadSchema);
    }

    void fetchCompletionEntities(options.connection, options.onLoadSchema)
      .then((entities) => {
        if (!cancelled) {
          setCompletionEntities(entities);
          setState({
            status: "ready",
            entityCount: entities.length,
            connectionId: options.connection?.id,
          });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            status: "error",
            entityCount: 0,
            connectionId: options.connection?.id,
          });
        }
        options.onError?.(error);
      });

    return () => {
      cancelled = true;
    };
  }, [contextKey]);

  return state;
}
