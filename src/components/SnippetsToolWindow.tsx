import { useMemo, useState } from "react";
import {
  LuDownload,
  LuPencil,
  LuPlus,
  LuTrash2,
  LuUpload,
} from "react-icons/lu";

import { databaseLabel } from "../lib/query";
import {
  SUPPORTED_SNIPPET_DATABASE_KINDS,
  filterSnippets,
} from "../lib/snippets";
import { DestructiveConfirmDialog } from "./DestructiveConfirmDialog";
import type {
  AppToast,
  DatabaseKind,
  QuerySnippet,
} from "../types";

export type SnippetScope = "app" | "project";
type SnippetScopeFilter = SnippetScope | "all";

export interface SnippetSaveRequest {
  existing?: QuerySnippet;
  name: string;
  databaseKinds: DatabaseKind[];
  query: string;
  tags: string[];
  folderPath?: string;
  description?: string;
}

export interface SnippetsToolWindowProps {
  appSnippets: QuerySnippet[];
  projectSnippets: QuerySnippet[];
  projectAvailable: boolean;
  activeDatabaseKind?: DatabaseKind;
  onSaveSnippet: (scope: SnippetScope, request: SnippetSaveRequest) => Promise<void>;
  onDeleteSnippet: (scope: SnippetScope, snippet: QuerySnippet) => Promise<void>;
  onCreateQueryTab: (scope: SnippetScope, snippet: QuerySnippet) => void;
  onImportSnippets: (scope: SnippetScope) => Promise<void>;
  onExportSnippets: (scope: SnippetScope, snippets: QuerySnippet[]) => Promise<void>;
  onNotify: (toast: Omit<AppToast, "id">) => void;
}

interface ScopedSnippet {
  scope: SnippetScope;
  snippet: QuerySnippet;
}

interface EditorState {
  scope: SnippetScope;
  lockedScope: boolean;
  existing?: QuerySnippet;
  name: string;
  databaseKinds: DatabaseKind[];
  query: string;
  tagsText: string;
  folderPath: string;
  description: string;
}

interface PendingSnippetDelete {
  scope: SnippetScope;
  snippet: QuerySnippet;
}

export function SnippetsToolWindow({
  appSnippets,
  projectSnippets,
  projectAvailable,
  activeDatabaseKind,
  onSaveSnippet,
  onDeleteSnippet,
  onCreateQueryTab,
  onImportSnippets,
  onExportSnippets,
  onNotify,
}: SnippetsToolWindowProps) {
  const [searchText, setSearchText] = useState("");
  const [scopeFilter, setScopeFilter] = useState<SnippetScopeFilter>("all");
  const [databaseFilter, setDatabaseFilter] = useState<DatabaseKind | "all">(
    activeDatabaseKind ?? "all",
  );
  const [folderFilter, setFolderFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [defaultCreateScope, setDefaultCreateScope] = useState<SnippetScope>("app");
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [snippetPendingDelete, setSnippetPendingDelete] =
    useState<PendingSnippetDelete | null>(null);
  const [deletingSnippet, setDeletingSnippet] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  const scopedSnippets = useMemo<ScopedSnippet[]>(() => [
    ...appSnippets.map((snippet) => ({ scope: "app" as const, snippet })),
    ...projectSnippets.map((snippet) => ({ scope: "project" as const, snippet })),
  ], [appSnippets, projectSnippets]);

  const allTags = useMemo(() => {
    const tags = new Set<string>();
    for (const entry of scopedSnippets) {
      for (const tag of entry.snippet.tags) {
        tags.add(tag);
      }
    }
    return Array.from(tags).sort((left, right) => left.localeCompare(right));
  }, [scopedSnippets]);
  const allFolders = useMemo(() => {
    const folders = new Set<string>();
    for (const entry of scopedSnippets) {
      if (entry.snippet.folderPath) {
        folders.add(entry.snippet.folderPath);
      }
    }
    return Array.from(folders).sort((left, right) => left.localeCompare(right));
  }, [scopedSnippets]);

  const visibleSnippets = useMemo(() => {
    const scoped = scopedSnippets.filter((entry) =>
      scopeFilter === "all" ? true : entry.scope === scopeFilter,
    );
    const filteredSnippets = filterSnippets(
      scoped.map((entry) => entry.snippet),
      {
        databaseKind: databaseFilter,
        folderPath: folderFilter,
        tags: tagFilter === "all" ? [] : [tagFilter],
        searchText,
      },
    );
    const visibleIds = new Set(filteredSnippets.map((snippet) => snippet.id));
    return scoped.filter((entry) => visibleIds.has(entry.snippet.id));
  }, [
    databaseFilter,
    folderFilter,
    scopedSnippets,
    scopeFilter,
    searchText,
    tagFilter,
  ]);

  const groupedSnippets = useMemo(() => groupSnippets(visibleSnippets), [visibleSnippets]);

  function openCreate() {
    const scope = projectAvailable ? defaultCreateScope : "app";
    setEditorError(null);
    setEditor({
      scope,
      lockedScope: false,
      name: "",
      databaseKinds: activeDatabaseKind ? [activeDatabaseKind] : ["postgresql"],
      query: "",
      tagsText: "",
      folderPath: "",
      description: "",
    });
  }

  function openEdit(scope: SnippetScope, snippet: QuerySnippet) {
    setEditorError(null);
    setEditor({
      scope,
      lockedScope: true,
      existing: snippet,
      name: snippet.name,
      databaseKinds: snippet.databaseKinds,
      query: snippet.query,
      tagsText: snippet.tags.join(", "),
      folderPath: snippet.folderPath ?? "",
      description: snippet.description ?? "",
    });
  }

  async function saveEditor() {
    if (!editor) {
      return;
    }

    try {
      if (editor.scope === "project" && !projectAvailable) {
        throw new Error("Open a project before creating project snippets.");
      }

      await onSaveSnippet(editor.scope, {
        existing: editor.existing,
        name: editor.name,
        databaseKinds: editor.databaseKinds,
        query: editor.query,
        tags: parseTagsText(editor.tagsText),
        folderPath: editor.folderPath,
        description: editor.description,
      });
      setEditor(null);
      setEditorError(null);
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : String(error));
    }
  }

  async function confirmDeleteSnippet() {
    if (!snippetPendingDelete) {
      return;
    }

    setDeletingSnippet(true);
    try {
      await onDeleteSnippet(
        snippetPendingDelete.scope,
        snippetPendingDelete.snippet,
      );
    } catch (error) {
      onNotify({
        tone: "error",
        title: "Could not delete snippet",
        message: error instanceof Error ? error.message : "Delete failed.",
      });
    } finally {
      setDeletingSnippet(false);
      setSnippetPendingDelete(null);
    }
  }

  const actionScope: SnippetScope =
    scopeFilter === "project" && projectAvailable ? "project" : "app";
  const canUseProjectScope = projectAvailable;

  return (
    <section className="relative flex h-full min-h-0 flex-col">
      <div className="border-b border-[color:var(--db-border-strong)] p-3">
        <div className="flex items-center gap-2">
          <input
            className="db-input min-w-0 flex-1"
            aria-label="Search snippets"
            placeholder="Search snippets"
            value={searchText}
            onChange={(event) => setSearchText(event.currentTarget.value)}
          />
          <button
            type="button"
            className="db-button-primary inline-flex items-center gap-1.5"
            onClick={openCreate}
          >
            <LuPlus aria-hidden="true" />
            Add
          </button>
        </div>

        <div className="mt-3 grid gap-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs">
              <span className="db-text-secondary">Scope</span>
              <select
                className="db-input"
                aria-label="Filter snippets by scope"
                value={scopeFilter}
                onChange={(event) =>
                  setScopeFilter(event.currentTarget.value as SnippetScopeFilter)
                }
              >
                <option value="all">All</option>
                <option value="app">App</option>
                <option value="project" disabled={!projectAvailable}>Project</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs">
              <span className="db-text-secondary">Database</span>
              <select
                className="db-input"
                aria-label="Filter snippets by database"
                value={databaseFilter}
                onChange={(event) =>
                  setDatabaseFilter(event.currentTarget.value as DatabaseKind | "all")
                }
              >
                <option value="all">All</option>
                {SUPPORTED_SNIPPET_DATABASE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {databaseLabel(kind)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-xs">
            <span className="db-text-secondary">Folder</span>
            <select
              className="db-input"
              aria-label="Filter snippets by folder"
              value={folderFilter}
              onChange={(event) => setFolderFilter(event.currentTarget.value)}
            >
              <option value="all">All</option>
              {allFolders.map((folder) => (
                <option key={folder} value={folder}>{folder}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            <span className="db-text-secondary">Tag</span>
            <select
              className="db-input"
              aria-label="Filter snippets by tag"
              value={tagFilter}
              onChange={(event) => setTagFilter(event.currentTarget.value)}
            >
              <option value="all">All</option>
              {allTags.map((tag) => (
                <option key={tag} value={tag}>{tag}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="db-button-secondary inline-flex items-center justify-center gap-1.5"
              disabled={actionScope === "project" && !projectAvailable}
              onClick={() => {
                void onImportSnippets(actionScope);
              }}
            >
              <LuUpload aria-hidden="true" />
              Import
            </button>
            <button
              type="button"
              className="db-button-secondary inline-flex items-center justify-center gap-1.5"
              disabled={visibleSnippets.length === 0}
              onClick={() => {
                void onExportSnippets(
                  actionScope,
                  visibleSnippets.map((entry) => entry.snippet),
                );
              }}
            >
              <LuDownload aria-hidden="true" />
              Export
            </button>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3">
        {visibleSnippets.length === 0 ? (
          <EmptyState text="No snippets match the current filters." />
        ) : (
          <div className="grid gap-4">
            {groupedSnippets.map((group) => (
              <section key={group.folder} className="grid gap-2">
                <h3 className="db-text-muted text-xs font-semibold uppercase tracking-[0.18em]">
                  {group.folder}
                </h3>
                {group.entries.map((entry) => (
                  <SnippetCard
                    key={`${entry.scope}:${entry.snippet.id}`}
                    scope={entry.scope}
                    snippet={entry.snippet}
                    onCreateQueryTab={() => onCreateQueryTab(entry.scope, entry.snippet)}
                    onEdit={() => openEdit(entry.scope, entry.snippet)}
                    onDelete={() => {
                      setSnippetPendingDelete(entry);
                    }}
                  />
                ))}
              </section>
            ))}
          </div>
        )}
      </div>

      {editor ? (
        <SnippetEditor
          editor={editor}
          projectAvailable={canUseProjectScope}
          defaultCreateScope={defaultCreateScope}
          error={editorError}
          onDefaultCreateScopeChange={setDefaultCreateScope}
          onChange={setEditor}
          onCancel={() => setEditor(null)}
          onSave={() => {
            void saveEditor();
          }}
        />
      ) : null}

      <DestructiveConfirmDialog
        open={snippetPendingDelete !== null}
        title="Remove snippet permanently?"
        message={
          snippetPendingDelete
            ? `Remove "${snippetPendingDelete.snippet.name}" permanently? This cannot be undone.`
            : ""
        }
        confirming={deletingSnippet}
        onCancel={() => setSnippetPendingDelete(null)}
        onConfirm={() => {
          void confirmDeleteSnippet();
        }}
      />
    </section>
  );
}

function SnippetCard({
  scope,
  snippet,
  onCreateQueryTab,
  onEdit,
  onDelete,
}: {
  scope: SnippetScope;
  snippet: QuerySnippet;
  onCreateQueryTab: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="rounded-md border border-[color:var(--db-border-subtle)] bg-[color:var(--db-panel-muted-bg)] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className="db-text-primary min-w-0 truncate text-sm font-semibold">
              {snippet.name}
            </h4>
            <span className="db-text-muted rounded-full border border-[color:var(--db-border-subtle)] px-1.5 py-0.5 text-[10px] uppercase">
              {scope}
            </span>
          </div>
          <p className="db-text-muted mt-1 text-xs">
            {snippet.databaseKinds.map(databaseLabel).join(", ")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className="db-button-icon db-button-icon-sm"
            title="New query tab"
            onClick={onCreateQueryTab}
          >
            <LuPlus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="db-button-icon db-button-icon-sm"
            title="Edit snippet"
            onClick={onEdit}
          >
            <LuPencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="db-button-icon db-button-icon-sm db-button-danger-ghost"
            title="Delete snippet"
            onClick={onDelete}
          >
            <LuTrash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
      {snippet.description ? (
        <p className="db-text-secondary mt-2 line-clamp-2 text-xs">
          {snippet.description}
        </p>
      ) : null}
      {snippet.tags.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {snippet.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-[color:var(--db-surface-hover)] px-2 py-0.5 text-[10px] text-[color:var(--db-text-secondary)]"
            >
              {tag}
            </span>
          ))}
        </div>
      ) : null}
      <pre className="db-text-muted mt-2 max-h-20 overflow-hidden whitespace-pre-wrap text-xs">
        {snippet.query}
      </pre>
    </article>
  );
}

function SnippetEditor({
  editor,
  projectAvailable,
  defaultCreateScope,
  error,
  onDefaultCreateScopeChange,
  onChange,
  onCancel,
  onSave,
}: {
  editor: EditorState;
  projectAvailable: boolean;
  defaultCreateScope: SnippetScope;
  error: string | null;
  onDefaultCreateScopeChange: (scope: SnippetScope) => void;
  onChange: (editor: EditorState) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  function toggleDatabaseKind(kind: DatabaseKind) {
    const databaseKinds = editor.databaseKinds.includes(kind)
      ? editor.databaseKinds.filter((entry) => entry !== kind)
      : [...editor.databaseKinds, kind];
    onChange({ ...editor, databaseKinds });
  }

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-[color:var(--db-overlay-bg)] p-3">
      <div className="db-panel max-h-full w-full max-w-md overflow-auto rounded-lg border border-[color:var(--db-border-strong)] p-4 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <h3 className="db-text-primary text-sm font-semibold">
            {editor.existing ? "Edit snippet" : "Add snippet"}
          </h3>
          <button
            type="button"
            className="db-text-muted text-sm hover:text-[var(--db-text-primary)]"
            onClick={onCancel}
          >
            Close
          </button>
        </div>
        <div className="mt-4 grid gap-3">
          <label className="grid gap-1 text-xs">
            <span className="db-text-secondary">Name</span>
            <input
              className="db-input"
              value={editor.name}
              onChange={(event) =>
                onChange({ ...editor, name: event.currentTarget.value })
              }
            />
          </label>
          <label className="grid gap-1 text-xs">
            <span className="db-text-secondary">Scope</span>
            <select
              className="db-input"
              value={editor.scope}
              disabled={editor.lockedScope}
              onChange={(event) => {
                const scope = event.currentTarget.value as SnippetScope;
                onDefaultCreateScopeChange(scope);
                onChange({ ...editor, scope });
              }}
            >
              <option value="app">App</option>
              <option value="project" disabled={!projectAvailable}>Project</option>
            </select>
          </label>
          {!editor.lockedScope && defaultCreateScope !== editor.scope ? (
            <p className="db-text-muted text-xs">New snippets use the selected scope.</p>
          ) : null}
          <fieldset className="grid gap-2 text-xs">
            <legend className="db-text-secondary">Database kinds</legend>
            <div className="grid grid-cols-2 gap-2">
              {SUPPORTED_SNIPPET_DATABASE_KINDS.map((kind) => (
                <label key={kind} className="db-text-secondary flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editor.databaseKinds.includes(kind)}
                    onChange={() => toggleDatabaseKind(kind)}
                  />
                  <span>{databaseLabel(kind)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="grid gap-1 text-xs">
            <span className="db-text-secondary">Folder</span>
            <input
              className="db-input"
              value={editor.folderPath}
              onChange={(event) =>
                onChange({ ...editor, folderPath: event.currentTarget.value })
              }
            />
          </label>
          <label className="grid gap-1 text-xs">
            <span className="db-text-secondary">Tags</span>
            <input
              className="db-input"
              value={editor.tagsText}
              onChange={(event) =>
                onChange({ ...editor, tagsText: event.currentTarget.value })
              }
            />
          </label>
          <label className="grid gap-1 text-xs">
            <span className="db-text-secondary">Description</span>
            <input
              className="db-input"
              value={editor.description}
              onChange={(event) =>
                onChange({ ...editor, description: event.currentTarget.value })
              }
            />
          </label>
          <label className="grid gap-1 text-xs">
            <span className="db-text-secondary">Query</span>
            <textarea
              className="db-input min-h-36 resize-y font-mono"
              value={editor.query}
              onChange={(event) =>
                onChange({ ...editor, query: event.currentTarget.value })
              }
            />
          </label>
          {error ? (
            <p className="text-xs text-[color:var(--db-danger)]">{error}</p>
          ) : null}
          <div className="flex justify-end gap-2">
            <button type="button" className="db-button-secondary" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="db-button-primary" onClick={onSave}>
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex h-full min-h-36 items-center justify-center px-4 text-center">
      <p className="db-text-muted text-sm">{text}</p>
    </div>
  );
}

function groupSnippets(entries: ScopedSnippet[]) {
  const groups = new Map<string, ScopedSnippet[]>();

  for (const entry of entries) {
    const folder = entry.snippet.folderPath || "Unfiled";
    groups.set(folder, [...(groups.get(folder) ?? []), entry]);
  }

  return Array.from(groups.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([folder, groupEntries]) => ({
      folder,
      entries: groupEntries.sort((left, right) =>
        left.snippet.name.localeCompare(right.snippet.name),
      ),
    }));
}

function parseTagsText(value: string) {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}
