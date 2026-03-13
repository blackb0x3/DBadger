import type { ConnectionConfig, SchemaNode } from "../types";

export interface TreeState {
  expanded: boolean;
  loaded: boolean;
  loading: boolean;
  children: SchemaNode[];
  error?: string;
}

export type SchemaTreeState = Record<string, TreeState>;

const ROOT_KEY = "__root__";

export function makeSchemaNodeKey(connectionId: string, node?: SchemaNode) {
  return `${connectionId}:${node ? node.path.join("/") : ROOT_KEY}`;
}

export function reconcileTreeState(
  currentTreeState: SchemaTreeState,
  previousConnections: ConnectionConfig[],
  nextConnections: ConnectionConfig[],
) {
  const previousSignatures = new Map(
    previousConnections.map((connection) => [
      connection.id,
      JSON.stringify(connection),
    ]),
  );
  const nextSignatures = new Map(
    nextConnections.map((connection) => [connection.id, JSON.stringify(connection)]),
  );

  const nextTreeState: SchemaTreeState = {};

  for (const [key, state] of Object.entries(currentTreeState)) {
    const separatorIndex = key.indexOf(":");
    const connectionId =
      separatorIndex === -1 ? key : key.slice(0, separatorIndex);
    const nextSignature = nextSignatures.get(connectionId);

    if (!nextSignature) {
      continue;
    }

    const previousSignature = previousSignatures.get(connectionId);
    const connectionChanged =
      previousSignature !== undefined && previousSignature !== nextSignature;

    if (!connectionChanged) {
      nextTreeState[key] = state;
      continue;
    }

    if (key === makeSchemaNodeKey(connectionId)) {
      nextTreeState[key] = {
        expanded: state.expanded,
        loaded: false,
        loading: false,
        children: [],
      };
    }
  }

  return nextTreeState;
}

export function resetTreeStateForConnection(
  currentTreeState: SchemaTreeState,
  connectionId: string,
  expanded = true,
) {
  const nextTreeState = Object.fromEntries(
    Object.entries(currentTreeState).filter(
      ([key]) => !key.startsWith(`${connectionId}:`),
    ),
  ) as SchemaTreeState;

  nextTreeState[makeSchemaNodeKey(connectionId)] = {
    expanded,
    loaded: false,
    loading: false,
    children: [],
  };

  return nextTreeState;
}

export function shouldLoadRootNode(state?: TreeState) {
  return Boolean(state?.expanded && !state.loaded && !state.loading && !state.error);
}
