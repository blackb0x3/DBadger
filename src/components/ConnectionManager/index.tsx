import { useEffect, useState } from "react";

import { databaseLabel } from "../../lib/query";
import {
  extractErrorMessage,
  type AppToast,
  type ConnectionConfig,
  type ConnectionTestResult,
} from "../../types";
import { ConnectionFields } from "./ConnectionFields";
import { Field } from "./Field";
import { makeDraft, parseDatabaseKind } from "./helpers";

interface ConnectionManagerProps {
  open: boolean;
  connections: ConnectionConfig[];
  onClose: () => void;
  onSave: (connection: ConnectionConfig) => Promise<void>;
  onDelete: (connectionId: string) => Promise<void>;
  onTest: (connection: ConnectionConfig) => Promise<ConnectionTestResult>;
  onNotify: (toast: Omit<AppToast, "id">) => void;
}

export function ConnectionManager({
  open,
  connections,
  onClose,
  onSave,
  onDelete,
  onTest,
  onNotify,
}: ConnectionManagerProps) {
  const [selectedId, setSelectedId] = useState<string>("new");
  const [draft, setDraft] = useState<ConnectionConfig>(makeDraft("postgresql"));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    if (selectedId === "new") {
      setDraft(makeDraft(draft.kind));
      return;
    }

    const connection = connections.find((entry) => entry.id === selectedId);
    if (connection) {
      setDraft(connection);
    }
  }, [connections, draft.kind, open, selectedId]);

  if (!open) {
    return null;
  }

  async function handleSave() {
    setSaving(true);
    try {
      await onSave(draft);
      setSelectedId(draft.id);
      onNotify({
        tone: "success",
        title: "Connection saved",
        message: `${draft.name || "Untitled connection"} is available in the workspace.`,
      });
    } catch (error) {
      onNotify({
        tone: "error",
        title: "Could not save connection",
        message: extractErrorMessage(error),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (selectedId === "new") {
      setDraft(makeDraft(draft.kind));
      return;
    }

    setSaving(true);
    try {
      const deletedName = draft.name || "Untitled connection";
      await onDelete(selectedId);
      setSelectedId("new");
      setDraft(makeDraft("postgresql"));
      onNotify({
        tone: "success",
        title: "Connection deleted",
        message: `${deletedName} was removed from local storage.`,
      });
    } catch (error) {
      onNotify({
        tone: "error",
        title: "Could not delete connection",
        message: extractErrorMessage(error),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setSaving(true);
    try {
      const result = await onTest(draft);
      onNotify({
        tone: result.success ? "success" : "info",
        title: result.success ? "Connection test passed" : "Connection test finished",
        message: result.message,
      });
    } catch (error) {
      onNotify({
        tone: "error",
        title: "Connection test failed",
        message: extractErrorMessage(error),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex bg-slate-950/80 backdrop-blur-sm">
      <div className="m-auto grid h-[min(880px,94vh)] w-[min(1714px,96vw)] grid-cols-[260px_minmax(0,1fr)] overflow-hidden rounded-[28px] border border-slate-800 bg-[#0c1321] shadow-[0_40px_120px_rgba(0,0,0,0.6)]">
        <aside className="border-r border-slate-800 bg-slate-950/80 p-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-500">
              Connections
            </h2>
            <button
              type="button"
              className="rounded-full border border-amber-300/30 px-3 py-1 text-xs text-amber-200 transition hover:border-amber-200"
              onClick={() => {
                setSelectedId("new");
                setDraft(makeDraft("postgresql"));
              }}
            >
              New
            </button>
          </div>
          <div className="space-y-2">
            {connections.map((connection) => (
              <button
                key={connection.id}
                type="button"
                className={`w-full rounded-2xl border px-3 py-3 text-left transition ${
                  selectedId === connection.id
                    ? "border-amber-300/60 bg-amber-400/10"
                    : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                }`}
                onClick={() => {
                  setSelectedId(connection.id);
                  setDraft(connection);
                }}
              >
                <div className="text-sm font-medium text-slate-100">{connection.name}</div>
                <div className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-500">
                  {databaseLabel(connection.kind)}
                </div>
              </button>
            ))}
          </div>
        </aside>
        <section className="flex min-h-0 flex-col">
          <header className="border-b border-slate-800 px-6 py-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl text-slate-50">
                  {selectedId === "new" ? "Create connection" : draft.name}
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Each database type keeps its own transport fields while sharing the same local JSON storage.
                </p>
              </div>
              <button
                type="button"
                className="rounded-full border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:border-slate-500 hover:text-white"
                onClick={onClose}
              >
                Close
              </button>
            </div>
          </header>
          <div className="grid min-h-0 flex-1 gap-6 overflow-auto px-6 py-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Display name">
                  <input
                    className="db-input"
                    value={draft.name}
                    onChange={(event) =>
                      setDraft({ ...draft, name: event.currentTarget.value })
                    }
                    placeholder="Local analytics"
                  />
                </Field>
                <Field label="Database type">
                  <select
                    className="db-input"
                    value={draft.kind}
                    onChange={(event) => {
                      const nextKind = parseDatabaseKind(event.currentTarget.value);
                      setDraft(makeDraft(nextKind, draft.id, draft.name));
                      setSelectedId("new");
                    }}
                  >
                    {(["postgresql", "sqlite", "mongodb", "neo4j", "azuresql"] as const).map((kind) => (
                      <option key={kind} value={kind}>
                        {databaseLabel(kind)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <ConnectionFields draft={draft} onChange={setDraft} />
            </div>
            <aside className="space-y-4 rounded-[24px] border border-slate-800 bg-slate-950/70 p-5">
              <h3 className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                Actions
              </h3>
              <button type="button" className="db-button-primary w-full" disabled={saving} onClick={handleSave}>
                Save connection
              </button>
              <button type="button" className="db-button-secondary w-full" disabled={saving} onClick={handleTest}>
                Test connection
              </button>
              <button type="button" className="db-button-danger w-full" disabled={saving} onClick={handleDelete}>
                Delete
              </button>
              <p className="text-sm leading-6 text-slate-400">
                Save, test, and delete feedback now appears as toasts so the
                form stays focused on connection details.
              </p>
            </aside>
          </div>
        </section>
      </div>
    </div>
  );
}
