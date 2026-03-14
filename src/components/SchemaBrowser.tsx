import { useEffect, useEffectEvent, useRef, useState } from "react";

import { ProjectBrowser } from "./ProjectBrowser";
import type { ProjectTreeNodeState } from "../hooks/useProjectWorkspace";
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
  type ProjectEntry,
  type SchemaNode,
  type WorkspaceProject,
} from "../types";

interface SchemaBrowserProps {
  project?: WorkspaceProject;
  projectTreeState: Record<string, ProjectTreeNodeState>;
  connections: ConnectionConfig[];
  activeConnectionId?: string;
  onActiveConnectionChange: (connectionId: string) => void;
  onOpenProject: () => void;
  onCloseProject: () => void;
  onRefreshProject: () => void;
  onToggleProjectNode: (node?: ProjectEntry) => void;
  onOpenProjectFile: (path: string) => void;
  onManageConnections: () => void;
  loadChildren: (
    connection: ConnectionConfig,
    node?: SchemaNode,
  ) => Promise<SchemaNode[]>;
}

export function SchemaBrowser({
  project,
  projectTreeState,
  connections,
  activeConnectionId,
  onActiveConnectionChange,
  onOpenProject,
  onCloseProject,
  onRefreshProject,
  onToggleProjectNode,
  onOpenProjectFile,
  onManageConnections,
  loadChildren,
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
    setTreeState((current) => resetTreeStateForConnection(current, connection.id));
  }

  return (
    <aside className="flex h-full flex-col border-r border-slate-900 bg-[#0c111b]">
      <div className="border-b border-slate-900 px-3 py-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Structure
            </p>
            <h2 className="mt-1 font-display text-lg text-slate-100">Navigator</h2>
          </div>
          <button
            type="button"
            className="rounded-full border border-slate-700 px-2 py-0.5 text-[4.5px] text-slate-300 transition hover:border-slate-500 hover:text-white"
            onClick={onManageConnections}
          >
            Manage
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 py-2">
        <div className="space-y-3">
          <ProjectBrowser
            project={project}
            treeState={projectTreeState}
            onOpenProject={onOpenProject}
            onCloseProject={onCloseProject}
            onRefreshProject={onRefreshProject}
            onToggleNode={onToggleProjectNode}
            onOpenFile={onOpenProjectFile}
          />

          {connections.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/70 p-4 text-sm text-slate-500">
              Add a connection to start browsing schemas.
            </div>
          ) : (
            <div className="space-y-1.5">
              {connections.map((connection) => {
                const rootKey = makeNodeKey(connection.id);
                const rootState = treeState[rootKey];
                const active = activeConnectionId === connection.id;

                return (
                  <div key={connection.id} className="overflow-hidden rounded-2xl border border-slate-900 bg-slate-950/60">
                    <div className="flex items-center gap-1.5 px-1.5 py-1.5">
                      <button
                        type="button"
                        className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left transition ${
                          active ? "bg-amber-400/10" : "hover:bg-slate-900/70"
                        }`}
                        onClick={() => {
                          onActiveConnectionChange(connection.id);
                          void toggleNode(connection);
                        }}
                      >
                        <span className="w-3 text-[11px] text-slate-500">
                          {rootState?.expanded ? "▾" : "▸"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-slate-100">
                            {connection.name}
                          </div>
                          <div className="truncate text-[10px] uppercase tracking-[0.14em] text-slate-500">
                            {databaseLabel(connection.kind)}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        className="rounded-full border border-slate-700 px-1.5 py-0.5 text-[4px] uppercase tracking-[0.08em] text-slate-300 transition hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={() => refreshConnection(connection)}
                        disabled={rootState?.loading}
                      >
                        {rootState?.loading ? "Loading" : "Refresh"}
                      </button>
                    </div>
                    {rootState?.expanded ? (
                      <div className="border-t border-slate-900 px-1.5 py-1.5">
                        <TreeChildren
                          connectionId={connection.id}
                          nodes={rootState.children}
                          treeState={treeState}
                          onToggle={(node) => void toggleNode(connection, node)}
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
  treeState: SchemaTreeState;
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
              className="flex w-full items-center gap-1.5 rounded-xl px-2 py-1.5 text-left text-[13px] text-slate-300 transition hover:bg-slate-900/80"
              style={{ paddingLeft: `${depth * 12 + 10}px` }}
              onClick={() => {
                if (!node.leaf) {
                  onToggle(node);
                }
              }}
            >
              <span className="w-3 text-[11px] text-slate-600">{node.leaf ? "•" : isExpanded ? "▾" : "▸"}</span>
              <NodeKindBadge kind={node.kind} />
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

function NodeKindBadge({ kind }: { kind: SchemaNode["kind"] }) {
  const shortLabel: Record<SchemaNode["kind"], string> = {
    database: "db",
    schema: "sch",
    table: "tbl",
    view: "vw",
    function: "fn",
    procedure: "proc",
    collection: "col",
    label: "lbl",
    relationshipType: "rel",
  };

  return (
    <span className="inline-flex min-w-8 justify-center rounded-full border border-slate-800 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-slate-500">
      {shortLabel[kind]}
    </span>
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
const makeNodeKey = makeSchemaNodeKey;
