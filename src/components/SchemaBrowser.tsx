import { useEffect, useState } from "react";

import { databaseLabel } from "../lib/query";
import type { ConnectionConfig, SchemaNode } from "../types";

interface SchemaBrowserProps {
  connections: ConnectionConfig[];
  activeConnectionId?: string;
  onActiveConnectionChange: (connectionId: string) => void;
  onManageConnections: () => void;
  loadChildren: (
    connection: ConnectionConfig,
    node?: SchemaNode,
  ) => Promise<SchemaNode[]>;
}

interface TreeState {
  expanded: boolean;
  loaded: boolean;
  loading: boolean;
  children: SchemaNode[];
  error?: string;
}

export function SchemaBrowser({
  connections,
  activeConnectionId,
  onActiveConnectionChange,
  onManageConnections,
  loadChildren,
}: SchemaBrowserProps) {
  const [treeState, setTreeState] = useState<Record<string, TreeState>>({});

  useEffect(() => {
    setTreeState((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) =>
          connections.some((connection) => key.startsWith(`${connection.id}:`)),
        ),
      ),
    );
  }, [connections]);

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
        error: undefined,
      },
    }));

    if (!nextExpanded || state?.loaded) {
      return;
    }

    try {
      const children = await loadChildren(connection, node);
      setTreeState((current) => ({
        ...current,
        [key]: {
          expanded: true,
          loaded: true,
          loading: false,
          children,
        },
      }));
    } catch (error) {
      setTreeState((current) => ({
        ...current,
        [key]: {
          expanded: true,
          loaded: false,
          loading: false,
          children: [],
          error: error instanceof Error ? error.message : String(error),
        },
      }));
    }
  }

  return (
    <aside className="flex h-full flex-col border-r border-slate-900 bg-[#0c111b]">
      <div className="border-b border-slate-900 px-4 py-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
              Structure
            </p>
            <h2 className="mt-2 font-display text-xl text-slate-100">Navigator</h2>
          </div>
          <button
            type="button"
            className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300 transition hover:border-slate-500 hover:text-white"
            onClick={onManageConnections}
          >
            Manage
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3 py-3">
        {connections.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-800 bg-slate-950/70 p-5 text-sm text-slate-500">
            Add a connection to start browsing schemas.
          </div>
        ) : (
          <div className="space-y-2">
            {connections.map((connection) => {
              const rootKey = makeNodeKey(connection.id);
              const rootState = treeState[rootKey];
              const active = activeConnectionId === connection.id;

              return (
                <div key={connection.id} className="overflow-hidden rounded-3xl border border-slate-900 bg-slate-950/60">
                  <button
                    type="button"
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${
                      active ? "bg-amber-400/10" : "hover:bg-slate-900/70"
                    }`}
                    onClick={() => {
                      onActiveConnectionChange(connection.id);
                      void toggleNode(connection);
                    }}
                  >
                    <span className="text-xs text-slate-500">{rootState?.expanded ? "▾" : "▸"}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-100">
                        {connection.name}
                      </div>
                      <div className="truncate text-[11px] uppercase tracking-[0.18em] text-slate-500">
                        {databaseLabel(connection.kind)}
                      </div>
                    </div>
                  </button>
                  {rootState?.expanded ? (
                    <div className="border-t border-slate-900 px-2 py-2">
                      <TreeChildren
                        connectionId={connection.id}
                        nodes={rootState.children}
                        treeState={treeState}
                        onToggle={(node) => void toggleNode(connection, node)}
                      />
                      {rootState.loading ? <TreeMessage message="Loading…" /> : null}
                      {rootState.error ? <TreeMessage message={rootState.error} tone="error" /> : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}

function TreeChildren({
  connectionId,
  nodes,
  treeState,
  onToggle,
  depth = 0,
}: {
  connectionId: string;
  nodes: SchemaNode[];
  treeState: Record<string, TreeState>;
  onToggle: (node: SchemaNode) => void;
  depth?: number;
}) {
  return (
    <div className="space-y-1">
      {nodes.map((node) => {
        const key = makeNodeKey(connectionId, node);
        const state = treeState[key];
        const isExpanded = state?.expanded ?? false;

        return (
          <div key={key}>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm text-slate-300 transition hover:bg-slate-900/80"
              style={{ paddingLeft: `${depth * 14 + 12}px` }}
              onClick={() => {
                if (!node.leaf) {
                  onToggle(node);
                }
              }}
            >
              <span className="w-4 text-slate-600">{node.leaf ? "•" : isExpanded ? "▾" : "▸"}</span>
              <span className="inline-flex rounded-full border border-slate-800 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-500">
                {node.kind}
              </span>
              <span className="truncate">{node.label}</span>
            </button>
            {!node.leaf && isExpanded ? (
              <div className="mt-1">
                <TreeChildren
                  connectionId={connectionId}
                  nodes={state?.children ?? []}
                  treeState={treeState}
                  onToggle={onToggle}
                  depth={depth + 1}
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
        tone === "error" ? "text-rose-300" : "text-slate-500"
      }`}
    >
      {message}
    </div>
  );
}

function makeNodeKey(connectionId: string, node?: SchemaNode) {
  return `${connectionId}:${node ? node.path.join("/") : "__root__"}`;
}
