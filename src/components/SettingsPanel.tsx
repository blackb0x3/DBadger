import {
  type ReactNode,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  areAppSettingsEqual,
  getAppSettingValue,
  makeResetAppSettings,
  setAppSettingValue,
} from "../lib/settings";
import {
  collectCategoryIds,
  collectSettingsNodeIds,
  filterSettingsTree,
  findSettingsNode,
  findSettingsNodePath,
  getDefaultSettingsNodeId,
  SETTINGS_TREE,
  type SettingsActionId,
  type SettingsCategoryNode,
  type SettingsChoiceFieldDefinition,
  type SettingsFieldDefinition,
  type SettingsNumberFieldDefinition,
  type SettingsPageNode,
  type SettingsToolWindowDefaultsFieldDefinition,
  type SettingsTreeNode,
} from "../lib/settingsSchema";
import type { AppSettings, AppSettingsPath } from "../types";

interface SettingsPanelProps {
  open: boolean;
  settings: AppSettings;
  saving: boolean;
  onClose: () => void;
  onSave: (settings: AppSettings) => Promise<boolean>;
  onAction?: (
    actionId: SettingsActionId,
    draftSettings: AppSettings,
  ) => Promise<AppSettings | void> | AppSettings | void;
}

const DEFAULT_EXPANDED_NODE_IDS = SETTINGS_TREE.map((node) => node.id);

export function SettingsPanel({
  open,
  settings,
  saving,
  onClose,
  onSave,
  onAction,
}: SettingsPanelProps) {
  const [draftSettings, setDraftSettings] = useState(settings);
  const [selectedNodeId, setSelectedNodeId] = useState(getDefaultSettingsNodeId());
  const [expandedNodeIds, setExpandedNodeIds] = useState<string[]>(
    DEFAULT_EXPANDED_NODE_IDS,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const deferredSearchQuery = useDeferredValue(searchQuery);

  useEffect(() => {
    if (!open) {
      return;
    }

    setDraftSettings(settings);
  }, [open, settings]);

  useEffect(() => {
    if (!open) {
      return;
    }

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setSelectedNodeId(getDefaultSettingsNodeId());
    setExpandedNodeIds(DEFAULT_EXPANDED_NODE_IDS);
    setSearchQuery("");
    window.requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });

    return () => {
      restoreFocusRef.current?.focus();
      restoreFocusRef.current = null;
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || saving) {
        return;
      }

      event.preventDefault();
      onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open, saving]);

  const visibleTree = filterSettingsTree(SETTINGS_TREE, deferredSearchQuery);
  const visibleNodeIds = collectSettingsNodeIds(visibleTree);
  const activeExpandedNodeIds =
    deferredSearchQuery.trim().length > 0
      ? collectCategoryIds(visibleTree)
      : expandedNodeIds;

  useEffect(() => {
    if (!open || visibleNodeIds.includes(selectedNodeId)) {
      return;
    }

    setSelectedNodeId(visibleTree[0]?.id ?? getDefaultSettingsNodeId());
  }, [open, selectedNodeId, visibleNodeIds, visibleTree]);

  const selectedNode =
    findSettingsNode(SETTINGS_TREE, selectedNodeId) ??
    findSettingsNode(SETTINGS_TREE, getDefaultSettingsNodeId());

  const hasChanges = !areAppSettingsEqual(draftSettings, settings);

  function ensureExpandedPath(nodeId: string) {
    const path = findSettingsNodePath(SETTINGS_TREE, nodeId);

    setExpandedNodeIds((current) => {
      const next = new Set(current);
      for (const entry of path.slice(0, -1)) {
        next.add(entry);
      }
      return [...next];
    });
  }

  function handleSelectNode(nodeId: string) {
    ensureExpandedPath(nodeId);
    setSelectedNodeId(nodeId);
  }

  function handleToggleNode(nodeId: string) {
    setExpandedNodeIds((current) =>
      current.includes(nodeId)
        ? current.filter((entry) => entry !== nodeId)
        : [...current, nodeId],
    );
  }

  async function handleApply() {
    if (!hasChanges || saving) {
      return true;
    }

    return onSave(draftSettings);
  }

  async function handleAction(actionId: SettingsActionId) {
    if (!onAction || saving) {
      return;
    }

    const nextSettings = await onAction(actionId, draftSettings);
    if (nextSettings) {
      setDraftSettings(nextSettings);
    }
  }

  async function handleOk() {
    const saved = await handleApply();
    if (saved) {
      onClose();
    }
  }

  if (!open) {
    return null;
  }

  return (
    <div className="db-overlay fixed inset-0 z-50 flex backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
        className="db-panel m-auto flex h-[min(820px,94vh)] w-[min(1240px,96vw)] flex-col overflow-hidden rounded-xl border shadow-[var(--db-shadow-strong)] outline-none"
      >
        <header className="border-b border-[color:var(--db-border-strong)] px-5 py-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
                Preferences
              </p>
              <h2 id="settings-title" className="db-text-primary mt-2 font-display text-2xl">Settings</h2>
              <p className="db-text-secondary mt-1 max-w-3xl text-sm">
                Configure preferences, local data recording, and import/export behavior.
              </p>
            </div>
            <button
              type="button"
              className="db-button-secondary"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[260px_minmax(0,1fr)]">
          <aside className="db-panel-soft flex min-h-0 flex-col border-r">
            <div className="border-b border-[color:var(--db-border-strong)] px-4 py-4">
              <label className="block">
                <span className="db-text-muted mb-2 block text-[10px] font-semibold uppercase tracking-[0.18em]">
                  Search
                </span>
                <div className="relative">
                  <span className="db-text-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm">
                    ⌕
                  </span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search settings"
                  className="db-input py-2.5 pl-9 pr-3 text-sm"
                  />
                </div>
              </label>
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-2 py-3">
              {visibleTree.length > 0 ? (
                <div className="space-y-1">
                  {visibleTree.map((node) => (
                    <SettingsTreeItem
                      key={node.id}
                      node={node}
                      selectedNodeId={selectedNodeId}
                      expandedNodeIds={activeExpandedNodeIds}
                      onSelectNode={handleSelectNode}
                      onToggleNode={handleToggleNode}
                    />
                  ))}
                </div>
              ) : (
                <div className="db-panel-muted rounded-2xl border border-dashed p-4 text-sm db-text-muted">
                  No settings match your search.
                </div>
              )}
            </div>
          </aside>

          <div className="min-h-0 overflow-auto px-6 py-5">
            {selectedNode?.kind === "page" ? (
              <SettingsPageView
                page={selectedNode}
                draftSettings={draftSettings}
                saving={saving}
                onChange={(field, nextValue, pathOverride) =>
                  setDraftSettings((current) => {
                    const path = pathOverride ?? ("path" in field ? field.path : undefined);
                    return path
                      ? setAppSettingValue(current, path, nextValue)
                      : current;
                  })
                }
                onAction={(actionId) => {
                  void handleAction(actionId);
                }}
              />
            ) : selectedNode ? (
              <SettingsOverviewView
                category={selectedNode}
                onNavigate={handleSelectNode}
              />
            ) : null}
          </div>
        </div>

        <footer className="flex items-center justify-between gap-4 border-t border-[color:var(--db-border-strong)] bg-[color:var(--db-panel-muted-bg)] px-5 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="db-button-secondary"
              disabled={saving}
              onClick={() =>
                setDraftSettings(makeResetAppSettings(draftSettings))
              }
            >
              Reset Defaults
            </button>
            <span className="db-text-muted text-sm">
              {hasChanges ? "Unsaved changes" : "No pending changes"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              className="db-button-secondary"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="db-button-secondary"
              disabled={saving || !hasChanges}
              onClick={() => {
                void handleApply();
              }}
            >
              Apply
            </button>
            <button
              type="button"
              className="db-button-primary"
              disabled={saving}
              onClick={() => {
                void handleOk();
              }}
            >
              OK
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function SettingsTreeItem({
  node,
  selectedNodeId,
  expandedNodeIds,
  onSelectNode,
  onToggleNode,
  depth = 0,
}: {
  node: SettingsTreeNode;
  selectedNodeId: string;
  expandedNodeIds: string[];
  onSelectNode: (nodeId: string) => void;
  onToggleNode: (nodeId: string) => void;
  depth?: number;
}) {
  const selected = selectedNodeId === node.id;
  const expanded =
    node.kind === "category" ? expandedNodeIds.includes(node.id) : false;

  return (
    <div>
      <div
        className={`flex items-center gap-1 rounded-xl px-2 py-1 ${
          selected ? "bg-[color:var(--db-surface-selected)]" : ""
        }`}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
      >
        {node.kind === "category" ? (
          <button
            type="button"
            className="db-text-muted flex h-5 w-5 items-center justify-center rounded-md text-xs transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
            aria-label={expanded ? `Collapse ${node.title}` : `Expand ${node.title}`}
            onClick={() => onToggleNode(node.id)}
          >
            {expanded ? "▾" : "▸"}
          </button>
        ) : (
          <span className="db-text-subtle inline-flex h-5 w-5 items-center justify-center text-[10px]">
            •
          </span>
        )}

        <button
          type="button"
          className={`min-w-0 flex-1 rounded-lg px-2 py-1 text-left text-sm transition ${
            selected
              ? "db-text-primary"
              : "db-text-secondary hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
          }`}
          onClick={() => onSelectNode(node.id)}
        >
          <span className="block truncate">{node.title}</span>
        </button>
      </div>

      {node.kind === "category" && expanded ? (
        <div className="mt-0.5 space-y-0.5">
          {node.children.map((child) => (
            <SettingsTreeItem
              key={child.id}
              node={child}
              selectedNodeId={selectedNodeId}
              expandedNodeIds={expandedNodeIds}
              onSelectNode={onSelectNode}
              onToggleNode={onToggleNode}
              depth={depth + 1}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SettingsOverviewView({
  category,
  onNavigate,
}: {
  category: SettingsCategoryNode;
  onNavigate: (nodeId: string) => void;
}) {
  return (
    <div>
      <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
        Category
      </p>
      <h3 className="db-text-primary mt-2 font-display text-3xl">{category.title}</h3>
      <p className="db-text-secondary mt-3 max-w-3xl text-base leading-7">
        {category.description}
      </p>

      <div className="db-panel-muted mt-8 overflow-hidden rounded-[24px] border">
        {category.children.map((child) => (
          <button
            key={child.id}
            type="button"
            className="grid w-full gap-3 border-b border-[color:var(--db-border-strong)] px-5 py-4 text-left transition last:border-b-0 hover:bg-[color:var(--db-surface-hover)] md:grid-cols-[minmax(180px,240px)_minmax(0,1fr)_auto] md:items-start"
            onClick={() => onNavigate(child.id)}
          >
            <div>
              <p className="db-text-muted text-[10px] font-semibold uppercase tracking-[0.18em]">
                {child.kind === "category" ? "Subcategory" : "Page"}
              </p>
              <h4 className="db-text-primary mt-1.5 text-base font-medium">{child.title}</h4>
            </div>
            <p className="db-text-secondary text-sm leading-6">
              {child.description}
            </p>
            <span className="db-text-muted justify-self-end self-center">→</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function SettingsPageView({
  page,
  draftSettings,
  saving,
  onChange,
  onAction,
}: {
  page: SettingsPageNode;
  draftSettings: AppSettings;
  saving: boolean;
  onChange: (
    field: SettingsFieldDefinition,
    nextValue: boolean | number | string,
    pathOverride?: AppSettingsPath,
  ) => void;
  onAction: (actionId: SettingsActionId) => void;
}) {
  return (
    <div>
      <h3 className="db-text-primary font-display text-2xl">{page.title}</h3>
      <p className="db-text-secondary mt-2 max-w-3xl text-sm leading-6">
        {page.description}
      </p>

      <div className="mt-6 divide-y divide-[color:var(--db-border-strong)]">
        {page.sections.map((section) => (
          <section
            key={section.id}
            className="py-5 first:pt-0 last:pb-0"
          >
            <h4 className="db-text-primary text-base font-medium">{section.title}</h4>
            {section.description ? (
              <p className="db-text-secondary mt-1 max-w-3xl text-sm leading-6">
                {section.description}
              </p>
            ) : null}

            <div className="mt-3 divide-y divide-[color:var(--db-border-subtle)]">
              {section.fields.map((field) => (
                <SettingsFieldView
                  key={field.id}
                  field={field}
                  draftSettings={draftSettings}
                  saving={saving}
                  value={"path" in field ? getAppSettingValue(draftSettings, field.path) : undefined}
                  onChange={(nextValue, pathOverride) =>
                    onChange(field, nextValue, pathOverride)
                  }
                  onAction={onAction}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function SettingsFieldView({
  field,
  draftSettings,
  saving,
  value,
  onChange,
  onAction,
}: {
  field: SettingsFieldDefinition;
  draftSettings: AppSettings;
  saving: boolean;
  value: boolean | number | string | undefined;
  onChange: (
    nextValue: boolean | number | string,
    pathOverride?: AppSettingsPath,
  ) => void;
  onAction: (actionId: SettingsActionId) => void;
}) {
  if (field.kind === "action") {
    return (
      <SettingsRow label={field.label} description={field.description}>
        <button
          type="button"
          className={field.tone === "danger" ? "db-button-secondary" : "db-button-primary"}
          disabled={saving}
          onClick={() => onAction(field.actionId)}
        >
          {field.label}
        </button>
      </SettingsRow>
    );
  }

  if (field.kind === "toolWindowDefaults") {
    return (
      <SettingsToolWindowDefaultsView
        field={field}
        settings={draftSettings}
        saving={saving}
        onChange={onChange}
      />
    );
  }

  if (field.kind === "number") {
    return (
      <SettingsNumberFieldView
        field={field}
        saving={saving}
        value={value ?? field.min}
        onChange={onChange}
      />
    );
  }

  if (field.kind === "switch" || field.kind === "checkbox") {
    return (
      <SettingsBooleanFieldView
        field={field}
        saving={saving}
        value={Boolean(value)}
        onChange={onChange}
      />
    );
  }

  return (
    <SettingsChoiceFieldView
      field={field}
      saving={saving}
      value={value ?? field.options[0]?.value ?? ""}
      onChange={onChange}
    />
  );
}

function SettingsRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-3 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <div className="min-w-0">
        <div className="db-text-primary text-sm font-medium">{label}</div>
        {description ? (
          <p className="db-text-secondary mt-1 max-w-2xl text-xs leading-5">
            {description}
          </p>
        ) : null}
      </div>
      <div className="md:justify-self-end">{children}</div>
    </div>
  );
}

function SettingsBooleanFieldView({
  field,
  saving,
  value,
  onChange,
}: {
  field: Extract<SettingsFieldDefinition, { kind: "switch" | "checkbox" }>;
  saving: boolean;
  value: boolean;
  onChange: (nextValue: boolean) => void;
}) {
  if (field.kind === "checkbox") {
    return (
      <SettingsRow label={field.label} description={field.description}>
        <input
          type="checkbox"
          checked={value}
          disabled={saving}
          className="h-5 w-5 rounded border-[color:var(--db-border-strong)] accent-[var(--db-accent-text)]"
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
      </SettingsRow>
    );
  }

  return (
    <SettingsRow label={field.label} description={field.description}>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        disabled={saving}
        className={`relative h-6 w-11 rounded-full border transition focus:outline-none focus:ring-2 focus:ring-[color:var(--db-accent-border)] ${
          value
            ? "border-[color:var(--db-accent-border)] bg-[color:var(--db-accent-muted-bg)]"
            : "border-[color:var(--db-border-strong)] bg-[color:var(--db-panel-muted-bg)]"
        } ${saving ? "cursor-not-allowed opacity-60" : ""}`}
        onClick={() => onChange(!value)}
      >
        <span
          aria-hidden="true"
          className={`absolute top-0.5 h-4.5 w-4.5 rounded-full bg-[color:var(--db-text-primary)] transition ${
            value ? "left-[21px]" : "left-0.5"
          }`}
        />
      </button>
    </SettingsRow>
  );
}

function SettingsChoiceFieldView({
  field,
  saving,
  value,
  onChange,
}: {
  field: SettingsChoiceFieldDefinition;
  saving: boolean;
  value: boolean | number | string;
  onChange: (nextValue: boolean | number | string) => void;
}) {
  const selectedOption =
    field.options.find((option) => option.value === value) ?? field.options[0];

  if (field.control === "select") {
    return (
      <SettingsRow
        label={field.label}
        description={selectedOption?.description ?? field.description}
      >
            <select
          className={`db-input h-9 rounded-lg px-3 py-1.5 text-sm ${
            field.width === "compact" ? "w-40" : "w-72"
          }`}
              value={String(value)}
              disabled={saving}
              onChange={(event) => {
                const nextOption = field.options.find(
                  (option) => String(option.value) === event.currentTarget.value,
                );

                if (nextOption) {
                  onChange(nextOption.value);
                }
              }}
            >
              {field.options.map((option) => (
                <option key={`${field.id}:${String(option.value)}`} value={String(option.value)}>
                  {option.title}
                </option>
              ))}
            </select>
      </SettingsRow>
    );
  }

  return (
    <SettingsRow
      label={field.label}
      description={selectedOption?.description ?? field.description}
    >
      <fieldset className="inline-flex max-w-full overflow-hidden rounded-lg border border-[color:var(--db-border-strong)]">
        <legend className="sr-only">{field.label}</legend>
        {field.options.map((option) => {
          const selected = option.value === value;

          return (
            <label
              key={`${field.id}:${String(option.value)}`}
              className={`min-w-0 border-r border-[color:var(--db-border-strong)] px-3 py-1.5 text-center text-sm last:border-r-0 ${
                selected
                  ? "bg-[color:var(--db-surface-selected)] text-[var(--db-text-primary)]"
                  : "db-text-secondary hover:bg-[color:var(--db-surface-hover)]"
              } ${saving ? "cursor-not-allowed opacity-70" : "cursor-pointer"}`}
            >
              <input
                type="radio"
                name={field.id}
                value={String(option.value)}
                checked={selected}
                disabled={saving}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span className="block truncate">{option.title}</span>
            </label>
          );
        })}
      </fieldset>
    </SettingsRow>
  );
}

function SettingsNumberFieldView({
  field,
  saving,
  value,
  onChange,
}: {
  field: SettingsNumberFieldDefinition;
  saving: boolean;
  value: boolean | number | string;
  onChange: (nextValue: boolean | number | string) => void;
}) {
  const numericValue = typeof value === "number" ? value : field.min;
  const [inputValue, setInputValue] = useState(String(numericValue));

  useEffect(() => {
    setInputValue(String(numericValue));
  }, [numericValue]);

  function commitValue(rawValue: string) {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) {
      setInputValue(String(numericValue));
      return;
    }

    const normalized = Math.min(
      field.max,
      Math.max(field.min, Math.round(parsed / field.step) * field.step),
    );

    setInputValue(String(normalized));
    onChange(normalized);
  }

  return (
    <SettingsRow
      label={field.label}
      description={`${field.description ? `${field.description} ` : ""}Min ${field.min.toLocaleString()}, max ${field.max.toLocaleString()}, step ${field.step}.`}
    >
          <input
            type="number"
            inputMode="numeric"
            min={field.min}
            max={field.max}
            step={field.step}
            value={inputValue}
            disabled={saving}
        className={`db-input h-9 rounded-lg px-3 py-1.5 text-sm ${
          field.width === "medium" ? "w-40" : "w-28"
        }`}
            onChange={(event) => setInputValue(event.target.value)}
            onBlur={(event) => commitValue(event.target.value)}
          />
    </SettingsRow>
  );
}

function SettingsToolWindowDefaultsView({
  field,
  settings,
  saving,
  onChange,
}: {
  field: SettingsToolWindowDefaultsFieldDefinition;
  settings: AppSettings;
  saving: boolean;
  onChange: (nextValue: boolean | number | string, path?: AppSettingsPath) => void;
}) {
  function changePath(path: AppSettingsPath, nextValue: boolean | number | string) {
    onChange(nextValue, path);
  }

  return (
    <div className="py-3">
      <div className="mb-3">
        <div className="db-text-primary text-sm font-medium">{field.label}</div>
        {field.description ? (
          <p className="db-text-secondary mt-1 text-xs leading-5">
            {field.description}
          </p>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-lg border border-[color:var(--db-border-strong)]">
        <table className="w-full text-sm">
          <thead className="bg-[color:var(--db-panel-muted-bg)] db-text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Tool window</th>
              <th className="w-32 px-3 py-2 text-left font-medium">Open</th>
              <th className="w-44 px-3 py-2 text-left font-medium">Default side</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[color:var(--db-border-subtle)]">
            {field.toolWindows.map((toolWindow) => {
              const defaults = settings.layout.toolWindowDefaults[toolWindow.id];
              const openPath =
                `layout.toolWindowDefaults.${toolWindow.id}.openOnStartup` as AppSettingsPath;
              const sidePath =
                `layout.toolWindowDefaults.${toolWindow.id}.defaultSide` as AppSettingsPath;

              return (
                <tr key={toolWindow.id}>
                  <td className="px-3 py-2 db-text-primary">{toolWindow.label}</td>
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={defaults.openOnStartup}
                      disabled={saving}
                      className="h-4 w-4 rounded border-[color:var(--db-border-strong)] accent-[var(--db-accent-text)]"
                      aria-label={`Open ${toolWindow.label} on startup`}
                      onChange={(event) =>
                        changePath(openPath, event.currentTarget.checked)
                      }
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={defaults.defaultSide}
                      disabled={saving}
                      className="db-input h-8 w-32 rounded-lg px-2 py-1 text-sm"
                      aria-label={`${toolWindow.label} default side`}
                      onChange={(event) => changePath(sidePath, event.currentTarget.value)}
                    >
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
