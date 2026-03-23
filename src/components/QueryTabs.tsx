import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { editor } from "monaco-editor";

import { getMonacoThemeName } from "../lib/appearance";
import {
  createMonacoEditorBridge,
  resolveQueryToRun,
} from "../lib/commands/editorBridge";
import type { EditorCommandBridge } from "../lib/commands/types";
import {
  clearConnectionContext,
  fetchCompletionEntities,
  setCompletionEntities,
  setConnectionContext,
} from "../lib/completions";
import { configureMonaco } from "../lib/monaco";
import {
  databaseLabel,
  getLanguageForConnection,
  isFileQueryTab,
  isQueryTabDirty,
} from "../lib/query";
import type {
  AppSettings,
  ConnectionConfig,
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
  onRun: (query: string) => void;
  onCancel: () => void;
  running: boolean;
  editorSettings: AppSettings["editor"];
  editorColorScheme: EditorColorScheme;
  onEditorBridgeChange?: (bridge: EditorCommandBridge | null) => void;
  onLoadSchema: (connection: ConnectionConfig, node?: SchemaNode) => Promise<SchemaNode[]>;
}

export function QueryTabs({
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
  const previousTabIdRef = useRef<string | undefined>(undefined);
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const editorTheme = getMonacoThemeName(editorColorScheme);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    onRunRef.current = onRun;
  }, [onRun]);

  useEffect(() => {
    if (!activeConnection) {
      clearConnectionContext(); // also resets completionEntities internally
      return;
    }
    // setConnectionContext resets completionEntities and any in-flight promise
    // so the async provider starts fresh for this connection.
    setConnectionContext(activeConnection, onLoadSchema);
    // Pre-warm: kick off the schema fetch in the background so entities are
    // cached before the user's first autocomplete trigger.
    let cancelled = false;
    fetchCompletionEntities(activeConnection, onLoadSchema)
      .then((entities) => {
        if (!cancelled) setCompletionEntities(entities);
      })
      .catch((err: unknown) => {
        console.error("[completions] failed to load schema entities", err);
      });
    return () => {
      cancelled = true;
    };
    // onLoadSchema is stable (defined at App level) — re-run only when the
    // connection itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConnection?.id]);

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

  const runActiveQuery = useEffectEvent(() => {
    if (!activeTab) {
      return;
    }

    onRun(resolveQueryToRun(editorInstanceRef.current, activeTab.query));
  });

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
          onRunRef.current(query);
        },
      }),
    );

    return () => {
      onEditorBridgeChange(null);
    };
  }, [activeTab?.id, onEditorBridgeChange]);

  const handleBeforeMount: BeforeMount = (monaco) => {
    configureMonaco(monaco);
  };

  const handleMount: OnMount = (editor, monaco) => {
    editorInstanceRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      runActiveQuery(); // eslint-disable-line react-hooks/rules-of-hooks -- useEffectEvent is stable
    });
  };

  function handleRun() {
    runActiveQuery(); // eslint-disable-line react-hooks/rules-of-hooks -- useEffectEvent is stable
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
            className="db-input !w-56 shrink-0"
            value={activeTab?.connectionId ?? ""}
            disabled={!activeTab}
            onChange={(event) =>
              activeTab
                ? onUpdateTab(activeTab.id, {
                    connectionId: event.currentTarget.value || undefined,
                  })
                : undefined
            }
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
              const tabConnection = connections.find(
                (connection) => connection.id === tab.connectionId,
              );
              const tabIsFile = isFileQueryTab(tab);
              const tabIsEditing = tab.id === editingTabId;

              return (
                <div
                  key={tab.id}
                  className={`group flex max-w-80 min-w-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition ${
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
                  {tabConnection ? (
                    <span className="db-badge hidden rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] md:inline-flex">
                      {databaseLabel(tabConnection.kind)}
                    </span>
                  ) : null}
                  {tabIsFile ? (
                    <span className="db-badge hidden rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] lg:inline-flex">
                      File
                    </span>
                  ) : (
                    <span className="db-badge hidden rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] lg:inline-flex">
                      Scratchpad
                    </span>
                  )}
                  {!tabIsEditing ? (
                    <button
                      type="button"
                      className="db-text-muted shrink-0 transition group-hover:text-[var(--db-text-primary)]"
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
                      ×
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
            title="New tab"
          >
            +
          </button>
          <span className="db-text-muted hidden shrink-0 text-[10px] uppercase tracking-[0.16em] xl:inline">
            {activeTab
              ? `${getLanguageForConnection(activeConnection)} · ${activeTabIsFile ? "File" : "Scratchpad"}`
              : "No tab open"}
          </span>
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
            language={getLanguageForConnection(activeConnection)}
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
}
