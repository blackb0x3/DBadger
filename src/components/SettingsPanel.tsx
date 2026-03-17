import {
  useDeferredValue,
  useEffect,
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
  type SettingsCategoryNode,
  type SettingsChoiceFieldDefinition,
  type SettingsFieldDefinition,
  type SettingsNumberFieldDefinition,
  type SettingsPageNode,
  type SettingsTreeNode,
} from "../lib/settingsSchema";
import type { AppSettings } from "../types";

interface SettingsPanelProps {
  open: boolean;
  settings: AppSettings;
  saving: boolean;
  onClose: () => void;
  onSave: (settings: AppSettings) => Promise<boolean>;
}

const DEFAULT_EXPANDED_NODE_IDS = SETTINGS_TREE.map((node) => node.id);

export function SettingsPanel({
  open,
  settings,
  saving,
  onClose,
  onSave,
}: SettingsPanelProps) {
  const [draftSettings, setDraftSettings] = useState(settings);
  const [selectedNodeId, setSelectedNodeId] = useState(getDefaultSettingsNodeId());
  const [expandedNodeIds, setExpandedNodeIds] = useState<string[]>(
    DEFAULT_EXPANDED_NODE_IDS,
  );
  const [searchQuery, setSearchQuery] = useState("");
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

    setSelectedNodeId(getDefaultSettingsNodeId());
    setExpandedNodeIds(DEFAULT_EXPANDED_NODE_IDS);
    setSearchQuery("");
  }, [open]);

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
    <div className="fixed inset-0 z-50 flex bg-slate-950/85 backdrop-blur-sm">
      <div className="m-auto flex h-[min(880px,94vh)] w-[min(1714px,96vw)] flex-col overflow-hidden rounded-[28px] border border-slate-800 bg-[#0c1321] shadow-[0_40px_120px_rgba(0,0,0,0.6)]">
        <header className="border-b border-slate-800 px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-300/70">
                Preferences
              </p>
              <h2 className="mt-2 font-display text-2xl text-slate-50">Settings</h2>
              <p className="mt-1 max-w-3xl text-sm text-slate-400">
                Organize DBadger preferences by category and page. Stored locally in
                `AppConfig/dbadger/settings.json`.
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

        <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)]">
          <aside className="flex min-h-0 flex-col border-r border-slate-800 bg-[#0a101b]">
            <div className="border-b border-slate-800 px-4 py-4">
              <label className="block">
                <span className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                  Search
                </span>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">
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
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-500">
                  No settings match your search.
                </div>
              )}
            </div>
          </aside>

          <div className="min-h-0 overflow-auto px-6 py-6">
            {selectedNode?.kind === "page" ? (
              <SettingsPageView
                page={selectedNode}
                draftSettings={draftSettings}
                saving={saving}
                onChange={(field, nextValue) =>
                  setDraftSettings((current) =>
                    setAppSettingValue(current, field.path, nextValue),
                  )
                }
              />
            ) : selectedNode ? (
              <SettingsOverviewView
                category={selectedNode}
                onNavigate={handleSelectNode}
              />
            ) : null}
          </div>
        </div>

        <footer className="flex items-center justify-between gap-4 border-t border-slate-800 bg-slate-950/30 px-6 py-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="db-button-secondary"
              disabled={saving}
              onClick={() =>
                setDraftSettings(
                  makeResetAppSettings({
                    activeProjectRootPath: draftSettings.activeProjectRootPath,
                    activeConnectionId: draftSettings.workspace.activeConnectionId,
                    expandedPaths: draftSettings.project.expandedPaths,
                  }),
                )
              }
            >
              Reset Defaults
            </button>
            <span className="text-sm text-slate-500">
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
          selected ? "bg-amber-400/12" : ""
        }`}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
      >
        {node.kind === "category" ? (
          <button
            type="button"
            className="flex h-5 w-5 items-center justify-center rounded-md text-xs text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
            aria-label={expanded ? `Collapse ${node.title}` : `Expand ${node.title}`}
            onClick={() => onToggleNode(node.id)}
          >
            {expanded ? "▾" : "▸"}
          </button>
        ) : (
          <span className="inline-flex h-5 w-5 items-center justify-center text-[10px] text-slate-600">
            •
          </span>
        )}

        <button
          type="button"
          className={`min-w-0 flex-1 rounded-lg px-2 py-1 text-left text-sm transition ${
            selected
              ? "text-slate-100"
              : "text-slate-300 hover:bg-slate-900/70 hover:text-white"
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
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-300/70">
        Category
      </p>
      <h3 className="mt-2 font-display text-3xl text-slate-50">{category.title}</h3>
      <p className="mt-3 max-w-3xl text-base leading-7 text-slate-400">
        {category.description}
      </p>

      <div className="mt-8 overflow-hidden rounded-[24px] border border-slate-800 bg-slate-950/55">
        {category.children.map((child) => (
          <button
            key={child.id}
            type="button"
            className="grid w-full gap-3 border-b border-slate-800/80 px-5 py-4 text-left transition last:border-b-0 hover:bg-slate-900/45 md:grid-cols-[minmax(180px,240px)_minmax(0,1fr)_auto] md:items-start"
            onClick={() => onNavigate(child.id)}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                {child.kind === "category" ? "Subcategory" : "Page"}
              </p>
              <h4 className="mt-1.5 text-base font-medium text-slate-100">{child.title}</h4>
            </div>
            <p className="text-sm leading-6 text-slate-400">
              {child.description}
            </p>
            <span className="justify-self-end self-center text-slate-500">→</span>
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
}: {
  page: SettingsPageNode;
  draftSettings: AppSettings;
  saving: boolean;
  onChange: (field: SettingsFieldDefinition, nextValue: boolean | number | string) => void;
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-300/70">
        Setting Page
      </p>
      <h3 className="mt-2 font-display text-3xl text-slate-50">{page.title}</h3>
      <p className="mt-3 max-w-3xl text-base leading-7 text-slate-400">
        {page.description}
      </p>

      <div className="mt-8 space-y-5">
        {page.sections.map((section) => (
          <section
            key={section.id}
            className="rounded-[24px] border border-slate-800 bg-slate-950/55 p-5"
          >
            <h4 className="text-lg font-medium text-slate-100">{section.title}</h4>
            {section.description ? (
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
                {section.description}
              </p>
            ) : null}

            <div className="mt-5 overflow-hidden rounded-[20px] border border-slate-800/90 bg-slate-950/45">
              {section.fields.map((field) => (
                <SettingsFieldView
                  key={field.id}
                  field={field}
                  saving={saving}
                  value={getAppSettingValue(draftSettings, field.path)}
                  onChange={(nextValue) => onChange(field, nextValue)}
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
  saving,
  value,
  onChange,
}: {
  field: SettingsFieldDefinition;
  saving: boolean;
  value: boolean | number | string;
  onChange: (nextValue: boolean | number | string) => void;
}) {
  if (field.kind === "number") {
    return (
      <SettingsNumberFieldView
        field={field}
        saving={saving}
        value={value}
        onChange={onChange}
      />
    );
  }

  return (
    <SettingsChoiceFieldView
      field={field}
      saving={saving}
      value={value}
      onChange={onChange}
    />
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
  return (
    <div className="border-b border-slate-800/80 px-4 py-4 last:border-b-0">
      <div className="min-w-0">
        {field.description ? (
          <p className="text-sm text-slate-400">{field.description}</p>
        ) : null}
      </div>

      <fieldset className="mt-3 grid w-full gap-2 md:grid-cols-2">
        <legend className="sr-only">{field.label}</legend>
        {field.options.map((option) => {
          const selected = option.value === value;

          return (
            <label
              key={`${field.id}:${String(option.value)}`}
              className={`flex min-w-0 items-start gap-3 rounded-2xl border px-3 py-2.5 text-left transition ${
                selected
                  ? "border-amber-300/60 bg-amber-400/10"
                  : "border-slate-800 bg-slate-900/70 hover:border-slate-700 hover:bg-slate-900/90"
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
              <span
                aria-hidden="true"
                className={`mt-0.5 inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border text-[10px] transition ${
                  selected
                    ? "border-amber-300/70 bg-amber-300/20 text-amber-100"
                    : "border-slate-700 text-transparent"
                }`}
              >
                •
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="truncate text-sm font-medium text-slate-100">
                    {option.title}
                  </div>
                  {selected ? (
                    <span className="rounded-full bg-amber-300/12 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-amber-100">
                      Selected
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-400">
                  {option.description}
                </p>
              </div>
            </label>
          );
        })}
      </fieldset>
    </div>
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
    <div className="border-b border-slate-800/80 px-4 py-4 last:border-b-0">
      <div className="min-w-0">
        {field.description ? (
          <p className="text-sm text-slate-400">{field.description}</p>
        ) : null}
      </div>

      <div className="mt-3 w-full max-w-[520px] rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3">
        <label className="block">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            Integer Value
          </span>
          <input
            type="number"
            inputMode="numeric"
            min={field.min}
            max={field.max}
            step={field.step}
            value={inputValue}
            disabled={saving}
            className="db-input mt-2 h-11 rounded-2xl px-3 py-2 text-sm"
            onChange={(event) => setInputValue(event.target.value)}
            onBlur={(event) => commitValue(event.target.value)}
          />
        </label>
        <p className="mt-2 text-xs leading-5 text-slate-500">
          Min {field.min.toLocaleString()}, max {field.max.toLocaleString()}, step {field.step}.
        </p>
      </div>
    </div>
  );
}
