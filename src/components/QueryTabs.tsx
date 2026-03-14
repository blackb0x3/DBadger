import Editor, { type OnMount } from "@monaco-editor/react";
import { useEffect, useEffectEvent, useRef } from "react";
import type { editor } from "monaco-editor";

import { configureMonaco } from "../lib/monaco";
import {
  databaseLabel,
  getLanguageForConnection,
  isFileQueryTab,
  isQueryTabDirty,
} from "../lib/query";
import type { ConnectionConfig, EditorWordWrapMode, QueryTab } from "../types";

interface QueryTabsProps {
  tabs: QueryTab[];
  activeTabId?: string;
  connections: ConnectionConfig[];
  onSelectTab: (tabId: string) => void;
  onAddTab: () => void;
  onCloseTab: (tabId: string) => Promise<boolean>;
  onUpdateTab: (tabId: string, patch: Partial<QueryTab>) => void;
  onOpenFile: () => void;
  onSave: () => Promise<boolean>;
  onSaveAs: () => Promise<boolean>;
  onSaveAll: () => Promise<number>;
  onRun: (query: string) => void;
  onCancel: () => void;
  running: boolean;
  editorWordWrap: EditorWordWrapMode;
  shortcutsEnabled: boolean;
}

export function QueryTabs({
  tabs,
  activeTabId,
  connections,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onUpdateTab,
  onOpenFile,
  onSave,
  onSaveAs,
  onSaveAll,
  onRun,
  onCancel,
  running,
  editorWordWrap,
  shortcutsEnabled,
}: QueryTabsProps) {
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  const activeConnection = connections.find(
    (connection) => connection.id === activeTab?.connectionId,
  );
  const activeTabIsFile = activeTab ? isFileQueryTab(activeTab) : false;
  const editorInstanceRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const viewStateCache = useRef<Map<string, editor.ICodeEditorViewState>>(new Map());
  const previousTabIdRef = useRef<string | undefined>(undefined);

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

  const runActiveQuery = useEffectEvent(() => {
    if (!activeTab) {
      return;
    }

    onRun(resolveQueryToRun(editorInstanceRef.current, activeTab.query));
  });

  const handleMount: OnMount = (editor, monaco) => {
    editorInstanceRef.current = editor;
    configureMonaco(monaco);
    monaco.editor.setTheme("dbadger-dark");
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      runActiveQuery(); // eslint-disable-line react-hooks/rules-of-hooks -- useEffectEvent is stable
    });
  };

  function handleRun() {
    runActiveQuery(); // eslint-disable-line react-hooks/rules-of-hooks -- useEffectEvent is stable
  }

  const handleSaveShortcut = useEffectEvent((mode: "save" | "saveAs" | "saveAll") => {
    if (!activeTab) {
      return;
    }

    if (mode === "saveAll") {
      void onSaveAll();
      return;
    }

    if (mode === "saveAs") {
      void onSaveAs();
      return;
    }

    void onSave();
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!shortcutsEnabled) {
        return;
      }

      if (event.key.toLowerCase() !== "s" || !(event.ctrlKey || event.metaKey)) {
        return;
      }

      event.preventDefault();

      if (event.altKey) {
        handleSaveShortcut("saveAll");
        return;
      }

      if (event.shiftKey) {
        handleSaveShortcut("saveAs");
        return;
      }

      handleSaveShortcut("save");
    }

    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [shortcutsEnabled]);

  return (
    <section className="flex h-full flex-col bg-[#101726]">
      <div className="border-b border-slate-900">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-auto">
            {tabs.map((tab) => {
              const tabConnection = connections.find(
                (connection) => connection.id === tab.connectionId,
              );

              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`group flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition ${
                    tab.id === activeTab?.id
                      ? "border-amber-300/40 bg-amber-400/10 text-amber-100"
                      : "border-slate-800 bg-slate-950/80 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                  onClick={() => onSelectTab(tab.id)}
                >
                  <span className="truncate">
                    {tab.title}
                    {isQueryTabDirty(tab) ? " *" : ""}
                  </span>
                  {tabConnection ? (
                    <span className="hidden rounded-full bg-slate-900 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-500 md:inline-flex">
                      {databaseLabel(tabConnection.kind)}
                    </span>
                  ) : null}
                  {isFileQueryTab(tab) ? (
                    <span className="hidden rounded-full bg-slate-900 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-500 lg:inline-flex">
                      File
                    </span>
                  ) : (
                    <span className="hidden rounded-full bg-slate-900 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-500 lg:inline-flex">
                      Scratchpad
                    </span>
                  )}
                  {tabs.length > 1 ? (
                    <span
                      className="text-slate-500 transition group-hover:text-slate-300"
                      onClick={(event) => {
                        event.stopPropagation();
                        void onCloseTab(tab.id).then((closed) => {
                          if (closed) viewStateCache.current.delete(tab.id);
                        });
                      }}
                    >
                      ×
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              className="db-button-secondary"
              onClick={onOpenFile}
            >
              Open file
            </button>
            <button type="button" className="db-button-secondary" onClick={onSave}>
              Save
            </button>
            <button type="button" className="db-button-secondary" onClick={onSaveAs}>
              Save As
            </button>
            <button type="button" className="db-button-secondary" onClick={() => void onSaveAll()}>
              Save All
            </button>
            <button type="button" className="db-button-secondary" onClick={onAddTab}>
              New tab
            </button>
          </div>
        </div>
        <div className="grid gap-3 border-t border-slate-900 px-4 py-3 xl:grid-cols-[220px_1fr_auto]">
          <select
            className="db-input"
            value={activeTab?.connectionId ?? ""}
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
          {activeTab && isFileQueryTab(activeTab) ? (
            <div
              className="db-input flex items-center text-sm text-slate-400"
              title={activeTab.source.path}
            >
              {activeTab.source.path}
            </div>
          ) : (
            <input
              className="db-input"
              value={activeTab?.title ?? ""}
              onChange={(event) =>
                activeTab
                  ? onUpdateTab(activeTab.id, { title: event.currentTarget.value })
                  : undefined
              }
              placeholder="Tab title"
            />
          )}
          {running ? (
            <button
              type="button"
              className="db-button-danger"
              onClick={onCancel}
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              className="db-button-primary"
              disabled={!activeTab || !activeTab.connectionId}
              onClick={handleRun}
            >
              Run query
            </button>
          )}
        </div>
        <div className="flex items-center justify-between border-t border-slate-900 px-4 py-2 text-xs uppercase tracking-[0.18em] text-slate-500">
          <span>{activeConnection ? databaseLabel(activeConnection.kind) : "Scratch tab"}</span>
          <span>
            {activeTabIsFile ? "Project/File tab" : "Scratchpad"} •{" "}
            {getLanguageForConnection(activeConnection)}
          </span>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {activeTab ? (
          <Editor
            theme="dbadger-dark"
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
              minimap: { enabled: false },
              fontFamily:
                '"IBM Plex Mono", "Cascadia Code", "Fira Code", monospace',
              fontLigatures: true,
              fontSize: 14,
              lineHeight: 22,
              padding: { top: 18 },
              smoothScrolling: true,
              scrollBeyondLastLine: false,
              wordWrap: editorWordWrap,
            }}
          />
        ) : null}
      </div>
    </section>
  );
}

function resolveQueryToRun(
  editorInstance: editor.IStandaloneCodeEditor | null,
  fallbackQuery: string,
) {
  const selection = editorInstance?.getSelection();
  const model = editorInstance?.getModel();

  if (selection && model && !selection.isEmpty()) {
    const selectedQuery = model.getValueInRange(selection).trim();

    if (selectedQuery.length > 0) {
      return selectedQuery;
    }
  }

  return editorInstance?.getValue() ?? fallbackQuery;
}
