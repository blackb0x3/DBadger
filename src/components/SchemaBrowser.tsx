import { useEffect, useEffectEvent, useRef, useState } from "react";

import {
  makeSchemaNodeKey,
  reconcileTreeState,
  resetTreeStateForConnection,
  shouldLoadRootNode,
  type SchemaTreeState,
} from "../lib/schemaTree";
import { databaseLabel } from "../lib/query";
import {
  extractErrorMessage,
  type ConnectionConfig,
  type SchemaNode,
} from "../types";
import { DatabaseIconBadge } from "./DatabaseIconBadge";

export interface SchemaBrowserProps {
  connections: ConnectionConfig[];
  activeConnectionId?: string;
  onActiveConnectionChange: (connectionId: string) => void;
  loadChildren: (
    connection: ConnectionConfig,
    node?: SchemaNode,
  ) => Promise<SchemaNode[]>;
  onInvalidateConnectionSchemaCache?: (connectionId: string) => void;
}

export function SchemaBrowser({
  connections,
  activeConnectionId,
  onActiveConnectionChange,
  loadChildren,
  onInvalidateConnectionSchemaCache,
}: SchemaBrowserProps) {
  const [treeState, setTreeState] = useState<SchemaTreeState>({});
  const previousConnectionsRef = useRef(connections);

  useEffect(() => {
    setTreeState((current) =>
      reconcileTreeState(current, previousConnectionsRef.current, connections),
    );
    previousConnectionsRef.current = connections;
  }, [connections]);

  useEffect(() => {
    for (const connection of connections) {
      const rootState = treeState[makeSchemaNodeKey(connection.id)];

      if (!shouldLoadRootNode(rootState)) {
        continue;
      }

      loadRootNode(connection);
    }
  }, [connections, treeState]);

  const loadRootNode = useEffectEvent((connection: ConnectionConfig) => {
    void loadNode(connection);
  });

  async function loadNode(connection: ConnectionConfig, node?: SchemaNode) {
    const key = makeNodeKey(connection.id, node);
    setTreeState((current) => ({
      ...current,
      [key]: {
        expanded: true,
        loaded: false,
        loading: true,
        children: current[key]?.children ?? [],
        error: undefined,
      },
    }));

    try {
      const children = await loadChildren(connection, node);
      setTreeState((current) => ({
        ...current,
        [key]: {
          expanded: current[key]?.expanded ?? true,
          loaded: true,
          loading: false,
          children,
          error: undefined,
        },
      }));
    } catch (error) {
      setTreeState((current) => ({
        ...current,
        [key]: {
          expanded: current[key]?.expanded ?? true,
          loaded: false,
          loading: false,
          children: [],
          error: extractErrorMessage(error),
        },
      }));
    }
  }

  async function toggleNode(connection: ConnectionConfig, node?: SchemaNode) {
    const key = makeNodeKey(connection.id, node);
    const state = treeState[key];
    const nextExpanded = !state?.expanded;

    setTreeState((current) => ({
      ...current,
      [key]: {
        expanded: nextExpanded,
        loaded: state?.loaded ?? false,
        loading: nextExpanded && !(state?.loaded ?? false),
        children: state?.children ?? [],
        error: nextExpanded ? undefined : state?.error,
      },
    }));

    if (!nextExpanded || state?.loaded) {
      return;
    }

    await loadNode(connection, node);
  }

  function refreshConnection(connection: ConnectionConfig) {
    onActiveConnectionChange(connection.id);
    onInvalidateConnectionSchemaCache?.(connection.id);
    setTreeState((current) => resetTreeStateForConnection(current, connection.id));
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto px-2 py-2">
      {connections.length === 0 ? (
        <div className="db-panel-muted rounded-2xl border border-dashed p-4 text-sm db-text-muted">
          Add a connection to start browsing schemas.
        </div>
      ) : (
        <div className="space-y-1.5">
          {connections.map((connection) => {
            const rootKey = makeNodeKey(connection.id);
            const rootState = treeState[rootKey];
            const active = activeConnectionId === connection.id;

            return (
              <div key={connection.id} className="db-panel-muted overflow-hidden rounded-2xl border">
                <div className="flex items-center gap-1.5 px-1.5 py-1.5">
                  <button
                    type="button"
                    className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left transition ${
                      active
                        ? "db-tree-button-active"
                        : "db-tree-button"
                    }`}
                    onClick={() => {
                      onActiveConnectionChange(connection.id);
                      void toggleNode(connection);
                    }}
                  >
                    <span className="db-text-muted w-3 text-[11px]">
                      {rootState?.expanded ? "▾" : "▸"}
                    </span>
                    <DatabaseIconBadge
                      kind={connection.kind}
                      className="db-badge inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full p-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="db-text-primary truncate text-[13px] font-medium">
                        {connection.name}
                      </div>
                      <div className="db-text-muted truncate text-[10px] uppercase tracking-[0.14em]">
                        {databaseLabel(connection.kind)}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="db-button-secondary db-button-compact"
                    onClick={() => refreshConnection(connection)}
                    disabled={rootState?.loading}
                  >
                    {rootState?.loading ? "Loading" : "Refresh"}
                  </button>
                </div>
                {rootState?.expanded ? (
                  <div className="border-t border-[color:var(--db-border-strong)] px-1.5 py-1.5">
                    <TreeChildren
                      connectionId={connection.id}
                      nodes={rootState.children}
                      treeState={treeState}
                      onToggle={(node) => void toggleNode(connection, node)}
                      depthGuides={[]}
                    />
                    {rootState.loading ? <TreeMessage message="Loading…" /> : null}
                    {rootState.error ? (
                      <TreeMessage message={rootState.error} tone="error" />
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TreeChildren({
  connectionId,
  nodes,
  treeState,
  onToggle,
  depthGuides,
}: {
  connectionId: string;
  nodes: SchemaNode[];
  treeState: SchemaTreeState;
  onToggle: (node: SchemaNode) => void;
  depthGuides: boolean[];
}) {
  return (
    <div>
      {nodes.map((node, index) => {
        const key = makeNodeKey(connectionId, node);
        const state = treeState[key];
        const isExpanded = state?.expanded ?? false;
        const isLast = index === nodes.length - 1;

        return (
          <div key={key}>
            <SchemaTreeRow
              node={node}
              expanded={isExpanded}
              loading={state?.loading}
              depthGuides={depthGuides}
              isLast={isLast}
              onClick={() => {
                if (!node.leaf) {
                  onToggle(node);
                }
              }}
            />
            {!node.leaf && isExpanded ? (
              <div>
                <TreeChildren
                  connectionId={connectionId}
                  nodes={state?.children ?? []}
                  treeState={treeState}
                  onToggle={onToggle}
                  depthGuides={[...depthGuides, !isLast]}
                />
                {state?.loading ? <TreeMessage message="Loading…" /> : null}
                {state?.error ? <TreeMessage message={state.error} tone="error" /> : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function SchemaTreeRow({
  node,
  expanded,
  loading,
  depthGuides,
  isLast,
  onClick,
}: {
  node: SchemaNode;
  expanded: boolean;
  loading?: boolean;
  depthGuides: boolean[];
  isLast: boolean;
  onClick: () => void;
}) {
  const connectorColumnWidth = 14;
  const connectorWidth = (depthGuides.length + 1) * connectorColumnWidth;
  const currentConnectorLeft = depthGuides.length * connectorColumnWidth + 6;
  const dataType = getNodeDataTypeLabel(node);

  return (
    <button
      type="button"
      className="db-tree-button group flex w-full items-center rounded-lg py-1 pr-2 text-left text-[13px] transition"
      onClick={onClick}
    >
      <span
        className="relative h-5 shrink-0"
        style={{ width: `${connectorWidth}px` }}
        aria-hidden="true"
      >
        {depthGuides.map((hasLine, index) =>
          hasLine ? (
            <span
              key={index}
              className="absolute bottom-0 top-0 border-l-2 border-[color:var(--db-border-subtle)] opacity-100"
              style={{ left: `${index * connectorColumnWidth + 6}px` }}
            />
          ) : null,
        )}
        <span
          className={`absolute top-0 border-l-2 border-[color:var(--db-border-subtle)] opacity-100 ${
            isLast ? "h-1/2" : "bottom-0"
          }`}
          style={{ left: `${currentConnectorLeft}px` }}
        />
        <span
          className="absolute top-1/2 w-2 border-t-2 border-[color:var(--db-border-subtle)] opacity-100"
          style={{ left: `${currentConnectorLeft}px` }}
        />
      </span>
      <span className="db-text-subtle flex h-5 w-4 shrink-0 items-center justify-center text-[11px]">
        {node.leaf ? "•" : expanded ? "▾" : "▸"}
      </span>
      <NodeKindBadge kind={node.kind} />
      <span className="ml-1.5 min-w-0 flex-1 truncate">
        <span>{node.label}</span>
        {dataType ? (
          <span className="db-text-muted ml-1.5 text-[11px]" title={dataType}>
            {dataType}
          </span>
        ) : null}
      </span>
      {loading ? (
        <span
          className="db-text-subtle ml-1.5 shrink-0 motion-safe:animate-pulse"
          aria-label="Loading"
        >
          Loading
        </span>
      ) : null}
    </button>
  );
}

function NodeKindBadge({ kind }: { kind: SchemaNode["kind"] }) {
  const shortLabel: Record<SchemaNode["kind"], string> = {
    database: "db",
    schema: "sch",
    table: "tbl",
    view: "vw",
    function: "fn",
    procedure: "proc",
    collection: "col",
    column: "fld",
    field: "fld",
    label: "lbl",
    property: "prop",
    relationshipType: "rel",
  };

  return (
    <span className="db-badge inline-flex min-w-8 justify-center rounded-full px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em]">
      {shortLabel[kind]}
    </span>
  );
}

function getNodeDataTypeLabel(node: SchemaNode) {
  if (!["column", "field", "property"].includes(node.kind)) {
    return undefined;
  }

  const dataType = node.meta?.dataType?.trim();
  return dataType && dataType.length > 0 ? dataType : undefined;
}

function TreeMessage({
  message,
  tone = "neutral",
}: {
  message: string;
  tone?: "neutral" | "error";
}) {
  return (
    <div
      className={`px-4 py-2 text-xs ${
        tone === "error" ? "db-text-danger" : "db-text-muted"
      }`}
    >
      {message}
    </div>
  );
}
const makeNodeKey = makeSchemaNodeKey;
