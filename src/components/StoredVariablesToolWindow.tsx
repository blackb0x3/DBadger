import { useMemo, useState } from "react";
import {
  LuKeyRound,
  LuPencil,
  LuPlus,
  LuTrash2,
} from "react-icons/lu";

import {
  STORED_VARIABLE_TYPES,
  defaultValueForVariableType,
  formatVariableEditorValue,
  isValidVariableName,
  parseVariableEditorValue,
  resolveActiveVariables,
} from "../lib/variables";
import type {
  AppToast,
  DatabaseKind,
  JsonValue,
  QueryTab,
  StoredVariable,
  StoredVariableScope,
  StoredVariableType,
} from "../types";

export interface StoredVariableSaveRequest {
  existing?: StoredVariable;
  name: string;
  scope: StoredVariableScope;
  type: StoredVariableType;
  isSecret: boolean;
  value?: JsonValue;
  secretValue?: string;
  description?: string;
}

export interface StoredVariablesToolWindowProps {
  activeTab?: QueryTab;
  databaseKind?: DatabaseKind;
  appVariables: StoredVariable[];
  projectVariables: StoredVariable[];
  sessionVariables: StoredVariable[];
  projectAvailable: boolean;
  onSaveVariable: (request: StoredVariableSaveRequest) => Promise<void>;
  onDeleteVariable: (variable: StoredVariable) => Promise<void>;
  onCreateMissing: (
    scope: StoredVariableScope,
    names: string[],
  ) => Promise<void>;
  onNotify: (toast: Omit<AppToast, "id">) => void;
}

type ViewScope = "active" | StoredVariableScope;

const VIEW_SCOPES: ViewScope[] = ["active", "session", "tab", "project", "app"];
const EDITABLE_SCOPES: StoredVariableScope[] = ["session", "tab", "project", "app"];

interface EditorState {
  existing?: StoredVariable;
  name: string;
  scope: StoredVariableScope;
  type: StoredVariableType;
  isSecret: boolean;
  valueText: string;
  description: string;
}

export function StoredVariablesToolWindow({
  activeTab,
  databaseKind,
  appVariables,
  projectVariables,
  sessionVariables,
  projectAvailable,
  onSaveVariable,
  onDeleteVariable,
  onCreateMissing,
  onNotify,
}: StoredVariablesToolWindowProps) {
  const [viewScope, setViewScope] = useState<ViewScope>("active");
  const [defaultCreateScope, setDefaultCreateScope] =
    useState<StoredVariableScope>("session");
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tabVariables = useMemo(() => activeTab?.variables ?? [], [activeTab]);
  const activeStatuses = useMemo(() => {
    if (!activeTab || !databaseKind) {
      return [];
    }

    return resolveActiveVariables({
      query: activeTab.query,
      databaseKind,
      appVariables,
      projectVariables,
      tabVariables,
      sessionVariables,
    });
  }, [
    activeTab,
    appVariables,
    databaseKind,
    projectVariables,
    sessionVariables,
    tabVariables,
  ]);
  const missingNames = activeStatuses
    .filter((entry) => entry.missing)
    .map((entry) => entry.parameter.name);

  const scopedVariables = getVariablesForScope(viewScope, {
    appVariables,
    projectVariables,
    tabVariables,
    sessionVariables,
  });

  function openCreate(scope: StoredVariableScope = defaultCreateScope) {
    setError(null);
    setEditor({
      name: "",
      scope,
      type: "string",
      isSecret: false,
      valueText: "",
      description: "",
    });
  }

  function openEdit(variable: StoredVariable) {
    setError(null);
    setEditor({
      existing: variable,
      name: variable.name,
      scope: variable.scope,
      type: variable.type,
      isSecret: variable.isSecret,
      valueText: formatVariableEditorValue(variable),
      description: variable.description ?? "",
    });
  }

  async function saveEditor() {
    if (!editor) {
      return;
    }

    try {
      const name = editor.name.trim();
      if (!isValidVariableName(name)) {
        throw new Error("Variable names must start with a letter or underscore.");
      }
      if (editor.scope === "project" && !projectAvailable) {
        throw new Error("Open a project before creating project variables.");
      }

      const value = editor.isSecret
        ? undefined
        : parseVariableEditorValue(editor.type, editor.valueText);
      const secretValue =
        editor.isSecret && editor.valueText.length > 0
          ? editor.valueText
          : undefined;
      if (secretValue !== undefined) {
        parseVariableEditorValue(editor.type, secretValue);
      }

      await onSaveVariable({
        existing: editor.existing,
        name,
        scope: editor.scope,
        type: editor.type,
        isSecret: editor.isSecret,
        value,
        secretValue,
        description: editor.description,
      });
      setEditor(null);
      setError(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    }
  }

  async function deleteVariable(variable: StoredVariable) {
    try {
      await onDeleteVariable(variable);
    } catch (deleteError) {
      onNotify({
        tone: "error",
        title: "Could not delete variable",
        message: deleteError instanceof Error ? deleteError.message : "Delete failed.",
      });
    }
  }

  async function createMissing() {
    if (missingNames.length === 0) {
      return;
    }

    try {
      await onCreateMissing(defaultCreateScope, missingNames);
    } catch (createError) {
      onNotify({
        tone: "error",
        title: "Could not create variables",
        message: createError instanceof Error ? createError.message : "Create failed.",
      });
    }
  }

  const createScope = viewScope === "active" ? defaultCreateScope : viewScope;
  const createDisabled = createScope === "project" && !projectAvailable;

  return (
    <section className="flex h-full min-h-0 flex-col">
      <div className="border-b border-[color:var(--db-border-strong)] px-3 py-3">
        <div className="flex flex-wrap items-center gap-1">
          {VIEW_SCOPES.map((scope) => (
            <button
              key={scope}
              type="button"
              className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                viewScope === scope
                  ? "bg-[color:var(--db-surface-selected)] text-[var(--db-text-primary)]"
                  : "db-text-secondary hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
              }`}
              onClick={() => setViewScope(scope)}
            >
              {scopeLabel(scope)}
            </button>
          ))}
          <button
            type="button"
            className="db-text-secondary mt-1 inline-flex basis-full items-center justify-center gap-1.5 rounded-full border border-[color:var(--db-border)] px-2.5 py-1 text-xs font-medium transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            title={
              createDisabled
                ? "Open a project before creating project variables"
                : `Add ${scopeLabel(createScope).toLowerCase()} parameter`
            }
            disabled={createDisabled}
            onClick={() => openCreate(createScope)}
          >
            <LuPlus className="h-4 w-4" aria-hidden="true" focusable="false" />
            <span>Add parameter</span>
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3">
        {viewScope === "active" ? (
          <ActiveVariableList
            statuses={activeStatuses}
            missingNames={missingNames}
            defaultCreateScope={defaultCreateScope}
            projectAvailable={projectAvailable}
            onDefaultCreateScopeChange={setDefaultCreateScope}
            onCreateMissing={() => {
              void createMissing();
            }}
          />
        ) : (
          <VariableList
            variables={scopedVariables}
            onEdit={openEdit}
            onDelete={(variable) => {
              void deleteVariable(variable);
            }}
          />
        )}
      </div>

      {editor ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[color:var(--db-overlay-bg)] p-3">
          <div className="db-panel w-full max-w-sm rounded-lg border border-[color:var(--db-border-strong)] p-4 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="db-text-primary text-sm font-semibold">
                {editor.existing ? "Edit variable" : "Add variable"}
              </h3>
              <button
                type="button"
                className="db-text-muted text-sm hover:text-[var(--db-text-primary)]"
                onClick={() => setEditor(null)}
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
                    setEditor({ ...editor, name: event.currentTarget.value })
                  }
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1 text-xs">
                  <span className="db-text-secondary">Scope</span>
                  <select
                    className="db-input"
                    value={editor.scope}
                    onChange={(event) =>
                      setEditor({
                        ...editor,
                        scope: event.currentTarget.value as StoredVariableScope,
                      })
                    }
                  >
                    {EDITABLE_SCOPES.map((scope) => (
                      <option
                        key={scope}
                        value={scope}
                        disabled={scope === "project" && !projectAvailable}
                      >
                        {scopeLabel(scope)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs">
                  <span className="db-text-secondary">Type</span>
                  <select
                    className="db-input"
                    value={editor.type}
                    onChange={(event) => {
                      const type = event.currentTarget.value as StoredVariableType;
                      setEditor({
                        ...editor,
                        type,
                        valueText: editor.isSecret
                          ? ""
                          : formatDefaultValue(type),
                      });
                    }}
                  >
                    {STORED_VARIABLE_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={editor.isSecret}
                  onChange={(event) =>
                    setEditor({
                      ...editor,
                      isSecret: event.currentTarget.checked,
                      valueText: "",
                    })
                  }
                />
                <span className="db-text-secondary">Store value in keychain</span>
              </label>
              <label className="grid gap-1 text-xs">
                <span className="db-text-secondary">
                  {editor.isSecret ? "Secret value" : "Value"}
                </span>
                {editor.type === "json" ? (
                  <textarea
                    className="db-input min-h-24 resize-y font-mono"
                    value={editor.valueText}
                    placeholder={editor.isSecret && editor.existing ? "Leave blank to keep existing secret" : undefined}
                    onChange={(event) =>
                      setEditor({ ...editor, valueText: event.currentTarget.value })
                    }
                  />
                ) : (
                  <input
                    className="db-input"
                    type={editor.isSecret ? "password" : "text"}
                    value={editor.valueText}
                    placeholder={editor.isSecret && editor.existing ? "Leave blank to keep existing secret" : undefined}
                    disabled={editor.type === "null" && !editor.isSecret}
                    onChange={(event) =>
                      setEditor({ ...editor, valueText: event.currentTarget.value })
                    }
                  />
                )}
              </label>
              <label className="grid gap-1 text-xs">
                <span className="db-text-secondary">Description</span>
                <input
                  className="db-input"
                  value={editor.description}
                  onChange={(event) =>
                    setEditor({
                      ...editor,
                      description: event.currentTarget.value,
                    })
                  }
                />
              </label>
              {error ? (
                <p className="text-xs text-[color:var(--db-danger)]">{error}</p>
              ) : null}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="db-button-secondary"
                  onClick={() => setEditor(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="db-button-primary"
                  onClick={() => {
                    void saveEditor();
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function ActiveVariableList({
  statuses,
  missingNames,
  defaultCreateScope,
  projectAvailable,
  onDefaultCreateScopeChange,
  onCreateMissing,
}: {
  statuses: ReturnType<typeof resolveActiveVariables>;
  missingNames: string[];
  defaultCreateScope: StoredVariableScope;
  projectAvailable: boolean;
  onDefaultCreateScopeChange: (scope: StoredVariableScope) => void;
  onCreateMissing: () => void;
}) {
  if (statuses.length === 0) {
    return <EmptyState text="No parameters detected in the active query." />;
  }

  return (
    <div className="grid gap-3">
      {missingNames.length > 0 ? (
        <div className="rounded-md border border-[color:var(--db-danger)]/40 bg-[color:var(--db-danger)]/10 p-3">
          <p className="text-xs font-medium text-[color:var(--db-danger)]">
            Missing: {missingNames.join(", ")}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <select
              className="db-input !h-8 min-w-0 flex-1 text-xs"
              value={defaultCreateScope}
              onChange={(event) =>
                onDefaultCreateScopeChange(
                  event.currentTarget.value as StoredVariableScope,
                )
              }
            >
              {EDITABLE_SCOPES.map((scope) => (
                <option
                  key={scope}
                  value={scope}
                  disabled={scope === "project" && !projectAvailable}
                >
                  {scopeLabel(scope)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="db-button-secondary"
              onClick={onCreateMissing}
            >
              Create
            </button>
          </div>
        </div>
      ) : null}

      {statuses.map((status) => (
        <div
          key={`${status.parameter.mode}:${status.parameter.name}:${status.parameter.ordinal ?? ""}`}
          className="rounded-md border border-[color:var(--db-border)] bg-[color:var(--db-panel-muted-bg)] p-3"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="db-text-primary truncate text-sm font-medium">
                {status.parameter.name}
              </p>
              <p className="db-text-muted text-xs">
                {status.parameter.mode}
                {status.parameter.ordinal ? ` #${status.parameter.ordinal}` : ""}
              </p>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                status.missing
                  ? "bg-[color:var(--db-danger)]/15 text-[color:var(--db-danger)]"
                  : "bg-[color:var(--db-success)]/15 text-[color:var(--db-success)]"
              }`}
            >
              {status.missing ? "Missing" : status.source}
            </span>
          </div>
          {status.variable ? (
            <p className="db-text-secondary mt-2 flex items-center gap-2 text-xs">
              {status.variable.isSecret ? (
                <LuKeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              ) : null}
              {status.variable.type}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function VariableList({
  variables,
  onEdit,
  onDelete,
}: {
  variables: StoredVariable[];
  onEdit: (variable: StoredVariable) => void;
  onDelete: (variable: StoredVariable) => void;
}) {
  if (variables.length === 0) {
    return <EmptyState text="No variables in this scope." />;
  }

  return (
    <div className="grid gap-3">
      {variables.map((variable) => (
        <div
          key={variable.id}
          className="rounded-md border border-[color:var(--db-border)] bg-[color:var(--db-panel-muted-bg)] p-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="db-text-primary truncate text-sm font-medium">
                {variable.name}
              </p>
              <p className="db-text-muted mt-1 text-xs">
                {scopeLabel(variable.scope)} · {variable.type}
                {variable.isSecret ? " · secret" : ""}
              </p>
              {variable.description ? (
                <p className="db-text-secondary mt-2 line-clamp-2 text-xs">
                  {variable.description}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {variable.isSecret ? (
                <LuKeyRound
                  className="db-text-muted h-4 w-4"
                  aria-label="Secret"
                />
              ) : null}
              <button
                type="button"
                className="db-text-muted flex h-7 w-7 items-center justify-center rounded-full hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
                title="Edit variable"
                onClick={() => onEdit(variable)}
              >
                <LuPencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="db-text-muted flex h-7 w-7 items-center justify-center rounded-full hover:bg-[color:var(--db-surface-hover)] hover:text-[color:var(--db-danger)]"
                title="Delete variable"
                onClick={() => onDelete(variable)}
              >
                <LuTrash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ))}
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

function getVariablesForScope(
  scope: ViewScope,
  variables: {
    appVariables: StoredVariable[];
    projectVariables: StoredVariable[];
    tabVariables: StoredVariable[];
    sessionVariables: StoredVariable[];
  },
) {
  switch (scope) {
    case "app":
      return variables.appVariables;
    case "project":
      return variables.projectVariables;
    case "tab":
      return variables.tabVariables;
    case "session":
      return variables.sessionVariables;
    case "active":
      return [];
  }
}

function formatDefaultValue(type: StoredVariableType) {
  const value = defaultValueForVariableType(type);
  return type === "json" ? JSON.stringify(value, null, 2) : String(value ?? "");
}

function scopeLabel(scope: ViewScope) {
  switch (scope) {
    case "active":
      return "Active";
    case "session":
      return "Session";
    case "tab":
      return "Tab";
    case "project":
      return "Project";
    case "app":
      return "App";
  }
}
