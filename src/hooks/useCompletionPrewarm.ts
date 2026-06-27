import { useEffect, useEffectEvent } from "react";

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
  configureConnectionContext?: boolean;
  clearContextOnMissingConnection?: boolean;
  onError?: (error: unknown) => void;
}

export function useCompletionPrewarm({
  connection,
  onLoadSchema,
  configureConnectionContext = false,
  clearContextOnMissingConnection = false,
  onError,
}: UseCompletionPrewarmOptions) {
  const prewarmConnection = useEffectEvent(async (isCancelled: () => boolean) => {
    if (!connection) {
      if (clearContextOnMissingConnection) {
        clearConnectionContext();
      }
      return;
    }

    if (configureConnectionContext) {
      setConnectionContext(connection, onLoadSchema);
    }

    try {
      const entities = await fetchCompletionEntities(connection, onLoadSchema);
      if (!isCancelled()) {
        setCompletionEntities(entities);
      }
    } catch (error) {
      onError?.(error);
    }
  });

  useEffect(() => {
    let cancelled = false;

    void prewarmConnection(() => cancelled);

    return () => {
      cancelled = true;
    };
  }, [connection?.id]);
}
