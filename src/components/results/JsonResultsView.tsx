import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import { useMemo, useState } from "react";

import type { EditorColorScheme, JsonValue, QueryResultSetData } from "../../types";
import { getMonacoThemeName } from "../../lib/appearance";
import { configureMonaco } from "../../lib/monaco";
import { JsonTree } from "../JsonTree";

interface JsonResultsViewProps {
  value: JsonValue;
  editorColorScheme: EditorColorScheme;
}

export function MessageResultsView({
  result,
}: {
  result: Extract<QueryResultSetData, { kind: "message" }>;
}) {
  return (
    <section className="db-table-shell h-full space-y-4 overflow-auto p-5">
      <div className="db-success-card rounded-2xl p-4 text-sm">
        {result.message}
      </div>
      {result.summary?.details ? <JsonTree value={result.summary.details} /> : null}
    </section>
  );
}

export function JsonResultsView({
  value,
  editorColorScheme,
}: JsonResultsViewProps) {
  const [jsonViewMode, setJsonViewMode] = useState<"preview" | "raw">("preview");
  const rawJson = useMemo(() => JSON.stringify(value, null, 2), [value]);

  const handleBeforeMount: BeforeMount = (monaco) => {
    configureMonaco(monaco);
  };

  const handleMount: OnMount = (editor) => {
    void editor.getAction("editor.action.formatDocument")?.run();
  };

  return (
    <section className="db-frame h-full overflow-auto p-4">
      <div className="db-panel-soft flex h-full min-h-0 flex-col rounded-[24px] border p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="db-text-muted text-xs font-semibold uppercase tracking-[0.22em]">
            JSON view
          </h3>
          <div className="db-panel-muted flex items-center gap-1 rounded-full border p-1">
            <button
              type="button"
              className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.16em] transition ${
                jsonViewMode === "preview"
                  ? "bg-[color:var(--db-accent-soft-bg)] text-[var(--db-accent-text)]"
                  : "db-text-secondary hover:text-[var(--db-text-primary)]"
              }`}
              onClick={() => setJsonViewMode("preview")}
            >
              Preview
            </button>
            <button
              type="button"
              className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.16em] transition ${
                jsonViewMode === "raw"
                  ? "bg-[color:var(--db-accent-soft-bg)] text-[var(--db-accent-text)]"
                  : "db-text-secondary hover:text-[var(--db-text-primary)]"
              }`}
              onClick={() => setJsonViewMode("raw")}
            >
              Raw
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {jsonViewMode === "preview" ? (
            <JsonTree value={value} label="results" defaultExpandedDepth={2} />
          ) : (
            <Editor
              height="100%"
              beforeMount={handleBeforeMount}
              theme={getMonacoThemeName(editorColorScheme)}
              defaultLanguage="json"
              value={rawJson}
              onMount={handleMount}
              options={{
                readOnly: true,
                wordWrap: "on",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                overviewRulerBorder: false,
                folding: true,
                lineNumbers: "on",
                glyphMargin: false,
                renderLineHighlight: "none",
                automaticLayout: true,
              }}
            />
          )}
        </div>
      </div>
    </section>
  );
}
