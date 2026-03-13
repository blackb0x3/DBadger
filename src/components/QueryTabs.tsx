import Editor, { type OnMount } from "@monaco-editor/react";
import { useEffectEvent, useRef } from "react";
import type { editor } from "monaco-editor";

import { configureMonaco } from "../lib/monaco";
import { databaseLabel, getLanguageForConnection } from "../lib/query";
import type { ConnectionConfig, EditorWordWrapMode, QueryTab } from "../types";

interface QueryTabsProps {
  tabs: QueryTab[];
  activeTabId?: string;
  connections: ConnectionConfig[];
  onSelectTab: (tabId: string) => void;
  onAddTab: () => void;
  onCloseTab: (tabId: string) => void;
  onUpdateTab: (tabId: string, patch: Partial<QueryTab>) => void;
  onRun: (query: string) => void;
  running: boolean;
  editorWordWrap: EditorWordWrapMode;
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
  running,
  editorWordWrap,
}: QueryTabsProps) {
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  const activeConnection = connections.find(
    (connection) => connection.id === activeTab?.connectionId,
  );
  const editorInstanceRef = useRef<editor.IStandaloneCodeEditor | null>(null);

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
                  <span className="truncate">{tab.title}</span>
                  {tabConnection ? (
                    <span className="hidden rounded-full bg-slate-900 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-500 md:inline-flex">
                      {databaseLabel(tabConnection.kind)}
                    </span>
                  ) : null}
                  {tabs.length > 1 ? (
                    <span
                      className="text-slate-500 transition group-hover:text-slate-300"
                      onClick={(event) => {
                        event.stopPropagation();
                        onCloseTab(tab.id);
                      }}
                    >
                      ×
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <button type="button" className="db-button-secondary shrink-0" onClick={onAddTab}>
            New tab
          </button>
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
          <button
            type="button"
            className="db-button-primary"
            disabled={!activeTab || running}
            onClick={handleRun}
          >
            {running ? "Running…" : "Run query"}
          </button>
        </div>
        <div className="flex items-center justify-between border-t border-slate-900 px-4 py-2 text-xs uppercase tracking-[0.18em] text-slate-500">
          <span>{activeConnection ? databaseLabel(activeConnection.kind) : "Scratch tab"}</span>
          <span>{getLanguageForConnection(activeConnection)}</span>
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
