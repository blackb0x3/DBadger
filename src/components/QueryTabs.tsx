import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { editor } from "monaco-editor";
import type { IconType } from "react-icons";
import { LuFileCode, LuNotebookTabs, LuX } from "react-icons/lu";
import { SiMongodb, SiNeo4J, SiPostgresql, SiSqlite } from "react-icons/si";
import { VscAzure } from "react-icons/vsc";
import { useCompletionPrewarm } from "../hooks/useCompletionPrewarm";

import { getMonacoThemeName } from "../lib/appearance";
import {
  createMonacoEditorBridge,
  resolveQueryToRun,
} from "../lib/commands/editorBridge";
import type { EditorCommandBridge } from "../lib/commands/types";
import { configureMonaco } from "../lib/monaco";
import { logger, redactConnectionMetadata } from "../lib/logger";
import {
  databaseLabel,
  getDatabaseKindForQueryTab,
  getLanguageForQueryTab,
  isFileQueryTab,
  isQueryTabDirty,
} from "../lib/query";
import type {
  AppSettings,
  ConnectionConfig,
  DatabaseKind,
  EditorNavigationTarget,
  EditorColorScheme,
  QueryTab,
  SchemaNode,
} from "../types";

interface QueryTabsProps {
  tabs: QueryTab[];
  activeTabId?: string;
  connections: ConnectionConfig[];
  onSelectTab: (tabId: string) => void;
  onAddTab: () => void;
  onCloseTab: (tabId: string) => Promise<boolean>;
  onUpdateTab: (tabId: string, patch: Partial<QueryTab>) => void;
  onRun: (tabId: string, query: string) => void;
  onCancel: () => void;
  running: boolean;
  editorSettings: AppSettings["editor"];
  editorColorScheme: EditorColorScheme;
  pendingEditorNavigationTarget?: EditorNavigationTarget;
  onPendingEditorNavigationTargetApplied?: () => void;
  onEditorBridgeChange?: (bridge: EditorCommandBridge | null) => void;
  onLoadSchema: (connection: ConnectionConfig, node?: SchemaNode) => Promise<SchemaNode[]>;
}

interface CompletionPrewarmStatusProps {
  activeTab?: QueryTab;
  activeConnection?: ConnectionConfig;
  contextKey: string;
  onLoadSchema: (connection: ConnectionConfig, node?: SchemaNode) => Promise<SchemaNode[]>;
}

const databaseIcons: Record<DatabaseKind, IconType> = {
  postgresql: SiPostgresql,
  sqlite: SiSqlite,
  mongodb: SiMongodb,
  neo4j: SiNeo4J,
  azuresql: VscAzure,
};

function DatabaseIconBadge({ kind }: { kind: DatabaseKind }) {
  const Icon = databaseIcons[kind];
  const label = databaseLabel(kind);

  return (
    <span
      className="db-badge hidden h-6 w-6 shrink-0 items-center justify-center rounded-full p-0 md:inline-flex"
      role="img"
      aria-label={label}
      title={label}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" focusable="false" />
    </span>
  );
}

function SourceIconBadge({ kind }: { kind: QueryTab["source"]["kind"] }) {
  const isFile = kind === "file";
  const Icon = isFile ? LuFileCode : LuNotebookTabs;
  const label = isFile ? "File tab" : "Scratchpad tab";

  return (
    <span
      className="db-badge hidden h-6 w-6 shrink-0 items-center justify-center rounded-full p-0 lg:inline-flex"
      role="img"
      aria-label={label}
      title={label}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" focusable="false" />
    </span>
  );
}

function CompletionPrewarmStatus({
  activeTab,
  activeConnection,
  contextKey,
  onLoadSchema,
}: CompletionPrewarmStatusProps) {
  const completionPrewarm = useCompletionPrewarm({
    connection: activeConnection,
    onLoadSchema,
    contextKey,
    configureConnectionContext: true,
    clearContextOnMissingConnection: true,
    onError: (error) => {
      logger.warn("completions.prewarm.failed", {
        error,
        ...(activeConnection ? redactConnectionMetadata(activeConnection) : {}),
      });
    },
  });

  if (!activeTab || !activeConnection) {
    return null;
  }

  if (completionPrewarm.status === "loading") {
    return (
      <span
        className="db-text-muted hidden min-w-36 shrink-0 items-center gap-2 text-xs lg:inline-flex"
        aria-live="polite"
      >
        <span
          className="h-3 w-3 rounded-full border border-[color:var(--db-border-strong)] border-t-[color:var(--db-accent)] motion-safe:animate-spin"
          aria-hidden="true"
        />
        Autocomplete loading
      </span>
    );
  }

  if (completionPrewarm.status === "error") {
    return (
      <span
        className="hidden min-w-36 shrink-0 text-xs text-[color:var(--db-danger)] lg:inline"
        aria-live="polite"
      >
        Autocomplete unavailable
      </span>
    );
  }

  return null;
}

export const QueryTabs = memo(function QueryTabs({
  tabs,
  activeTabId,
  connections,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onUpdateTab,
  onRun,
  onCancel,
  running,
  editorSettings,
  editorColorScheme,
  pendingEditorNavigationTarget,
  onPendingEditorNavigationTargetApplied,
  onEditorBridgeChange,
  onLoadSchema,
}: QueryTabsProps) {
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  const activeConnection = connections.find(
    (connection) => connection.id === activeTab?.connectionId,
  );
  const activeTabIsFile = activeTab ? isFileQueryTab(activeTab) : false;
  const activeTabRef = useRef<QueryTab | undefined>(activeTab);
  const editorInstanceRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const onRunRef = useRef(onRun);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const viewStateCache = useRef<Map<string, editor.ICodeEditorViewState>>(new Map());
  const appliedNavigationTargetRef = useRef<string | undefined>(undefined);
  const previousTabIdRef = useRef<string | undefined>(undefined);
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const editorTheme = getMonacoThemeName(editorColorScheme);
  const completionContextKey = activeTab
    ? `${activeTab.id}:${activeConnection?.id ?? "none"}`
    : "no-active-tab";
  const activeLanguage = getLanguageForQueryTab(activeTab, connections);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    onRunRef.current = onRun;
  }, [onRun]);

  useEffect(() => {
    const editorInstance = editorInstanceRef.current;
    const prevId = previousTabIdRef.current;
    const nextId = activeTab?.id;

    if (editorInstance && prevId && prevId !== nextId) {
      const viewState = editorInstance.saveViewState();
      if (viewState) {
        viewStateCache.current.set(prevId, viewState);
      }
    }

    if (editorInstance && nextId) {
      const savedState = viewStateCache.current.get(nextId);
      if (savedState) {
        editorInstance.restoreViewState(savedState);
      }
      editorInstance.focus();
    }

    previousTabIdRef.current = nextId;
  }, [activeTab?.id]);

  const applyPendingEditorNavigationTarget = useCallback((
    editorInstance: editor.IStandaloneCodeEditor | null =
      editorInstanceRef.current,
  ) => {
    if (
      !editorInstance ||
      !activeTab ||
      !isFileQueryTab(activeTab) ||
      !pendingEditorNavigationTarget ||
      activeTab.source.path !== pendingEditorNavigationTarget.path
    ) {
      return;
    }

    const targetKey = `${pendingEditorNavigationTarget.path}:${pendingEditorNavigationTarget.lineNumber}:${pendingEditorNavigationTarget.column}`;

    if (appliedNavigationTargetRef.current === targetKey) {
      return;
    }

    appliedNavigationTargetRef.current = targetKey;
    const position = {
      lineNumber: pendingEditorNavigationTarget.lineNumber,
      column: pendingEditorNavigationTarget.column,
    };

    editorInstance.setPosition(position);
    editorInstance.revealPositionInCenter(position);
    editorInstance.focus();
    logger.info("file.open.navigate", {
      path: pendingEditorNavigationTarget.path,
      lineNumber: pendingEditorNavigationTarget.lineNumber,
      column: pendingEditorNavigationTarget.column,
    });
    onPendingEditorNavigationTargetApplied?.();
  }, [
    activeTab,
    onPendingEditorNavigationTargetApplied,
    pendingEditorNavigationTarget,
  ]);

  useEffect(() => {
    if (!pendingEditorNavigationTarget) {
      appliedNavigationTargetRef.current = undefined;
    }
  }, [pendingEditorNavigationTarget]);

  useEffect(() => {
    applyPendingEditorNavigationTarget();
  }, [applyPendingEditorNavigationTarget]);

  useEffect(() => {
    if (!editingTabId) {
      return;
    }

    const editingTab = tabs.find((tab) => tab.id === editingTabId);
    if (!editingTab || isFileQueryTab(editingTab)) {
      setEditingTabId(null);
      setEditingTitle("");
      return;
    }

    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [editingTabId, tabs]);

  const runActiveQuery = useCallback(() => {
    const tab = activeTabRef.current;
    if (!tab) {
      return;
    }

    const query = resolveQueryToRun(editorInstanceRef.current, tab.query);
    onRunRef.current(tab.id, query);
  }, []);

  useEffect(() => {
    if (!onEditorBridgeChange) {
      return;
    }

    if (!activeTabRef.current) {
      onEditorBridgeChange(null);
      return;
    }

    onEditorBridgeChange(
      createMonacoEditorBridge({
        getEditor: () => editorInstanceRef.current,
        getQuery: () => activeTabRef.current?.query,
        onRun: (query) => {
          const tabId = activeTabRef.current?.id;
          if (tabId) {
            onRunRef.current(tabId, query);
          }
        },
      }),
    );

    return () => {
      onEditorBridgeChange(null);
    };
  }, [activeTab?.id, onEditorBridgeChange]);

  const handleBeforeMount: BeforeMount = (monaco) => {
    configureMonaco(monaco);
    logger.info("monaco.beforeMount.configured");
  };

  const handleMount: OnMount = (editor, monaco) => {
    editorInstanceRef.current = editor;
    logger.info("monaco.editor.mounted", {
      tabId: activeTabRef.current?.id,
      language: activeLanguage,
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      runActiveQuery();
    });
    applyPendingEditorNavigationTarget(editor);
  };

  function handleRun() {
    runActiveQuery();
  }

  function startRenamingTab(tab: QueryTab) {
    if (isFileQueryTab(tab)) {
      return;
    }

    setEditingTabId(tab.id);
    setEditingTitle(tab.title);
    onSelectTab(tab.id);
  }

  function cancelRenamingTab() {
    setEditingTabId(null);
    setEditingTitle("");
  }

  function commitRenamingTab(tab: QueryTab) {
    if (editingTabId !== tab.id) {
      return;
    }

    const nextTitle = editingTitle.trim();
    if (nextTitle && nextTitle !== tab.title) {
      onUpdateTab(tab.id, { title: nextTitle });
    }

    cancelRenamingTab();
  }

  return (
    <section className="db-panel flex h-full flex-col">
      <div className="border-b border-[color:var(--db-border-strong)]">
        <div className="flex items-center gap-3 px-4 py-3">
          <select
            className="db-input !w-[11.2rem] shrink-0"
            value={activeTab?.connectionId ?? ""}
            disabled={!activeTab}
            onChange={(event) => {
              const connectionId = event.currentTarget.value || undefined;

              if (activeTab) {
                onUpdateTab(activeTab.id, {
                  connectionId,
                });
              }
            }}
          >
            <option value="">No connection</option>
            {connections.map((connection) => (
              <option key={connection.id} value={connection.id}>
                {connection.name}
              </option>
            ))}
          </select>
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
            {tabs.map((tab) => {
              const tabDatabaseKind = getDatabaseKindForQueryTab(tab, connections);
              const tabIsFile = isFileQueryTab(tab);
              const tabIsEditing = tab.id === editingTabId;

              return (
                <div
                  key={tab.id}
                  className={`group flex max-w-48 min-w-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition ${
                    tab.id === activeTab?.id
                      ? "db-choice-card-selected db-text-accent"
                      : "db-choice-card db-text-secondary hover:text-[var(--db-text-primary)]"
                  } ${tabIsEditing ? "" : "cursor-pointer"}`}
                  onClick={() => {
                    if (!tabIsEditing) {
                      onSelectTab(tab.id);
                    }
                  }}
                  onDoubleClick={() => startRenamingTab(tab)}
                  title={tabIsFile ? tab.source.path : tab.title}
                >
                  {tabIsEditing ? (
                    <input
                      ref={renameInputRef}
                      aria-label="Rename tab"
                      className="min-w-0 flex-1 bg-transparent text-sm text-inherit outline-none"
                      value={editingTitle}
                      onBlur={() => commitRenamingTab(tab)}
                      onChange={(event) => setEditingTitle(event.currentTarget.value)}
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          commitRenamingTab(tab);
                        }

                        if (event.key === "Escape") {
                          event.preventDefault();
                          cancelRenamingTab();
                        }
                      }}
                    />
                  ) : (
                    <span className="truncate">
                      {tab.title}
                      {isQueryTabDirty(tab) ? " *" : ""}
                    </span>
                  )}
                  {tabDatabaseKind ? (
                    <DatabaseIconBadge kind={tabDatabaseKind} />
                  ) : null}
                  <SourceIconBadge kind={tab.source.kind} />
                  {!tabIsEditing ? (
                    <button
                      type="button"
                      className="db-text-muted flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)] focus-visible:bg-[color:var(--db-surface-hover)] focus-visible:text-[var(--db-text-primary)] focus-visible:outline-none group-hover:text-[var(--db-text-primary)]"
                      aria-label={`Close ${tab.title}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        void onCloseTab(tab.id).then((closed) => {
                          if (closed) {
                            viewStateCache.current.delete(tab.id);
                          }
                        });
                      }}
                    >
                      <LuX className="h-4 w-4" aria-hidden="true" focusable="false" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className="db-choice-card db-text-secondary shrink-0 rounded-full px-2.5 py-1.5 text-sm transition hover:text-[var(--db-text-primary)]"
            onClick={onAddTab}
            aria-label="New tab"
            title="New tab"
          >
            +
          </button>
          <span className="db-text-muted hidden shrink-0 text-[10px] uppercase tracking-[0.16em] xl:inline">
            {activeTab
              ? `${activeLanguage} · ${activeTabIsFile ? "File" : "Scratchpad"}`
              : "No tab open"}
          </span>
          <CompletionPrewarmStatus
            activeTab={activeTab}
            activeConnection={activeConnection}
            contextKey={completionContextKey}
            onLoadSchema={onLoadSchema}
          />
          {running ? (
            <button
              type="button"
              className="db-button-danger shrink-0"
              onClick={onCancel}
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              className="db-button-primary shrink-0"
              disabled={!activeTab || !activeTab.connectionId}
              onClick={handleRun}
            >
              Run query
            </button>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {activeTab ? (
          <Editor
            beforeMount={handleBeforeMount}
            theme={editorTheme}
            language={activeLanguage}
            value={activeTab.query}
            onChange={(value) =>
              onUpdateTab(activeTab.id, {
                query: value ?? "",
              })
            }
            onMount={handleMount}
            options={{
              automaticLayout: true,
              minimap: { enabled: editorSettings.minimap },
              fontFamily:
                '"IBM Plex Mono", "Cascadia Code", "Fira Code", monospace',
              fontLigatures: editorSettings.fontLigatures,
              fontSize: editorSettings.fontSize,
              insertSpaces: editorSettings.insertSpaces,
              lineHeight: editorSettings.lineHeight,
              lineNumbers: editorSettings.lineNumbers ? "on" : "off",
              padding: { top: 18 },
              renderWhitespace: editorSettings.renderWhitespace,
              smoothScrolling: true,
              scrollBeyondLastLine: editorSettings.scrollBeyondLastLine,
              tabSize: editorSettings.tabSize,
              wordWrap: editorSettings.wordWrap,
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center">
            <div>
              <p className="db-text-primary text-sm font-medium">
                No query tabs open
              </p>
              <p className="db-text-muted mt-2 text-sm">
                Create a new tab or open a query file to start working.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
});
