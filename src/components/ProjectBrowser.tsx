import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  FaDatabase,
  FaFile,
  FaFileAlt,
  FaFileCode,
  FaFolder,
  FaFolderOpen,
  FaJs,
  FaMarkdown,
  FaRegFolder,
  FaSyncAlt,
} from "react-icons/fa";
import { revealItemInDir } from "@tauri-apps/plugin-opener";

import type { ProjectTreeNodeState } from "../hooks/useProjectWorkspace";
import type { AppToast, ProjectEntry, WorkspaceProject } from "../types";

export interface ProjectBrowserProps {
  project?: WorkspaceProject;
  treeState: Record<string, ProjectTreeNodeState>;
  onOpenProject: () => void;
  onCloseProject: () => void;
  onRefreshProject: () => void;
  onToggleNode: (node?: ProjectEntry) => void;
  onOpenFile: (path: string) => void;
  onCreateFile: (parent: ProjectEntry | undefined, name: string) => Promise<void>;
  onCreateFolder: (parent: ProjectEntry | undefined, name: string) => Promise<unknown>;
  onRenameEntry: (node: ProjectEntry | undefined, name: string) => Promise<void>;
  onDuplicateEntry: (node: ProjectEntry, name?: string) => Promise<unknown>;
  onDeleteEntry: (node?: ProjectEntry) => Promise<boolean | undefined>;
  onNotify?: (toast: Omit<AppToast, "id">) => void;
}

type ProjectContextTarget =
  | { kind: "root"; entry: undefined }
  | { kind: "node"; entry: ProjectEntry };

type PromptAction = "createFile" | "createFolder" | "rename" | "duplicate";

interface ContextMenuState {
  x: number;
  y: number;
  target: ProjectContextTarget;
}

interface PromptState {
  action: PromptAction;
  target: ProjectContextTarget;
  title: string;
  label: string;
  initialValue: string;
}

export function ProjectBrowser({
  project,
  treeState,
  onOpenProject,
  onCloseProject,
  onRefreshProject,
  onToggleNode,
  onOpenFile,
  onCreateFile,
  onCreateFolder,
  onRenameEntry,
  onDuplicateEntry,
  onDeleteEntry,
  onNotify,
}: ProjectBrowserProps) {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [promptState, setPromptState] = useState<PromptState | null>(null);
  const [promptValue, setPromptValue] = useState("");
  const [promptError, setPromptError] = useState<string>();

  useEffect(() => {
    if (!contextMenu) {
      return;
    }

    function closeContextMenu() {
      setContextMenu(null);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeContextMenu();
      }
    }

    document.addEventListener("mousedown", closeContextMenu);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", closeContextMenu);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!promptState) {
      return;
    }

    setPromptValue(promptState.initialValue);
    setPromptError(undefined);
  }, [promptState]);

  if (!project) {
    return (
      <section className="db-panel-muted rounded-2xl border p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="db-text-muted text-[10px] font-semibold uppercase tracking-[0.18em]">
              Project
            </p>
            <h3 className="db-text-primary mt-1.5 font-display text-base">
              No folder open
            </h3>
          </div>
          <button
            type="button"
            className="db-pill-accent rounded-full px-2 py-0.5 text-[4.5px] transition"
            onClick={onOpenProject}
          >
            Open folder
          </button>
        </div>
        <p className="db-text-muted mt-3 text-sm">
          Pick one directory to act as the active workspace project. Query files
          inside it can be opened into editor tabs.
        </p>
      </section>
    );
  }

  const activeProject = project;
  const rootState = treeState[activeProject.rootPath];
  const rootTarget: ProjectContextTarget = { kind: "root", entry: undefined };

  function openPrompt(nextPrompt: PromptState) {
    setContextMenu(null);
    setPromptState(nextPrompt);
  }

  async function submitPrompt() {
    if (!promptState) {
      return;
    }

    const value = promptValue.trim();

    if (value.length === 0) {
      setPromptError("Enter a name.");
      return;
    }

    try {
      switch (promptState.action) {
        case "createFile":
          await onCreateFile(promptState.target.entry, value);
          break;
        case "createFolder":
          await onCreateFolder(promptState.target.entry, value);
          break;
        case "rename":
          await onRenameEntry(promptState.target.entry, value);
          break;
        case "duplicate": {
          const entry = resolveTargetEntry(promptState.target, activeProject);
          await onDuplicateEntry(entry, value);
          break;
        }
      }

      setPromptState(null);
    } catch (error) {
      setPromptError(error instanceof Error ? error.message : String(error));
    }
  }

  async function copyPath(target: ProjectContextTarget) {
    const path = resolveTargetEntry(target, activeProject).path;
    await navigator.clipboard.writeText(path);
    onNotify?.({
      tone: "success",
      title: "Path copied",
      message: path,
    });
  }

  async function revealPath(target: ProjectContextTarget) {
    const path = resolveTargetEntry(target, activeProject).path;
    await revealItemInDir(path);
  }

  return (
    <section className="db-panel-muted relative flex h-full flex-col overflow-hidden rounded-2xl border">
      <div className="border-b border-[color:var(--db-border-strong)] px-3 py-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5">
          <div className="min-w-0">
            <p className="db-text-muted text-[10px] font-semibold uppercase tracking-[0.18em]">
              Project
            </p>
            <h3 className="db-text-primary mt-1.5 truncate font-display text-base">
              {activeProject.name}
            </h3>
          </div>
          <div className="flex shrink-0 items-center justify-end gap-1.5">
            <button
              type="button"
              className="db-pill rounded-full px-1.5 py-0.5 text-[4px] uppercase tracking-[0.08em] transition"
              onClick={onOpenProject}
            >
              Swap
            </button>
            <button
              type="button"
              className="db-pill rounded-full px-1.5 py-0.5 text-[4px] uppercase tracking-[0.08em] transition disabled:cursor-not-allowed disabled:opacity-50"
              onClick={onRefreshProject}
              disabled={rootState?.loading}
            >
              {rootState?.loading ? "Loading" : "Sync"}
            </button>
            <button
              type="button"
              className="db-pill-danger rounded-full px-1.5 py-0.5 text-[4px] uppercase tracking-[0.08em] transition"
              onClick={onCloseProject}
            >
              Close
            </button>
          </div>
          <p
            className="db-text-muted col-span-2 min-w-0 truncate text-[11px]"
            title={activeProject.rootPath}
          >
            {activeProject.rootPath}
          </p>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-1.5 py-1.5">
        <TreeRow
          label={activeProject.name}
          target={rootTarget}
          expanded={rootState?.expanded}
          loading={rootState?.loading}
          depthGuides={[]}
          isLast
          onContextMenu={(event) => {
            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY, target: rootTarget });
          }}
          onClick={() => onToggleNode()}
        />

        {rootState?.expanded ? (
          <div className="mt-1">
            <ProjectTree
              nodes={rootState.children}
              treeState={treeState}
              onToggleNode={onToggleNode}
              onOpenFile={onOpenFile}
              onContextMenu={(event, target) => {
                event.preventDefault();
                setContextMenu({ x: event.clientX, y: event.clientY, target });
              }}
              depthGuides={[]}
            />
            {rootState.loading ? <TreeMessage message="Loading..." /> : null}
            {rootState.error ? (
              <TreeMessage message={rootState.error} tone="error" />
            ) : null}
          </div>
        ) : null}
      </div>

      {contextMenu ? (
        <ProjectContextMenu
          state={contextMenu}
          project={activeProject}
          onOpenFile={onOpenFile}
          onRefreshProject={onRefreshProject}
          onPrompt={openPrompt}
          onCopyPath={(target) => {
            void copyPath(target);
          }}
          onReveal={(target) => {
            void revealPath(target);
          }}
          onDelete={(target) => {
            setContextMenu(null);
            void onDeleteEntry(target.entry);
          }}
        />
      ) : null}

      {promptState ? (
        <NamePromptDialog
          title={promptState.title}
          label={promptState.label}
          value={promptValue}
          error={promptError}
          onValueChange={setPromptValue}
          onCancel={() => setPromptState(null)}
          onSubmit={() => {
            void submitPrompt();
          }}
        />
      ) : null}
    </section>
  );
}

function ProjectTree({
  nodes,
  treeState,
  onToggleNode,
  onOpenFile,
  onContextMenu,
  depthGuides,
}: {
  nodes: ProjectEntry[];
  treeState: Record<string, ProjectTreeNodeState>;
  onToggleNode: (node?: ProjectEntry) => void;
  onOpenFile: (path: string) => void;
  onContextMenu: (
    event: React.MouseEvent,
    target: ProjectContextTarget,
  ) => void;
  depthGuides: boolean[];
}) {
  return (
    <div>
      {nodes.map((node, index) => {
        const state = treeState[node.path];
        const isDirectory = node.kind === "directory";
        const isLast = index === nodes.length - 1;
        const target: ProjectContextTarget = { kind: "node", entry: node };

        return (
          <div key={node.path}>
            <TreeRow
              label={node.name}
              target={target}
              expanded={state?.expanded}
              loading={state?.loading}
              depthGuides={depthGuides}
              isLast={isLast}
              onContextMenu={(event) => onContextMenu(event, target)}
              onClick={() =>
                isDirectory ? onToggleNode(node) : onOpenFile(node.path)
              }
            />

            {isDirectory && state?.expanded ? (
              <div>
                <ProjectTree
                  nodes={state.children}
                  treeState={treeState}
                  onToggleNode={onToggleNode}
                  onOpenFile={onOpenFile}
                  onContextMenu={onContextMenu}
                  depthGuides={[...depthGuides, !isLast]}
                />
                {state.loading ? <TreeMessage message="Loading..." /> : null}
                {state.error ? <TreeMessage message={state.error} tone="error" /> : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function TreeRow({
  label,
  target,
  expanded,
  loading,
  depthGuides,
  isLast,
  onContextMenu,
  onClick,
}: {
  label: string;
  target: ProjectContextTarget;
  expanded?: boolean;
  loading?: boolean;
  depthGuides: boolean[];
  isLast: boolean;
  onContextMenu: (event: React.MouseEvent) => void;
  onClick: () => void;
}) {
  const entry = target.kind === "root" ? undefined : target.entry;
  const isDirectory = !entry || entry.kind === "directory";
  const Icon = resolveFileIcon(entry);
  const isRoot = target.kind === "root";
  const connectorColumnWidth = 14;
  const connectorWidth = isRoot ? 0 : (depthGuides.length + 1) * connectorColumnWidth;
  const currentConnectorLeft = depthGuides.length * connectorColumnWidth + 6;

  return (
    <button
      type="button"
      className="db-tree-button group flex w-full items-center rounded-lg py-1 pr-2 text-left text-[13px] transition"
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      <span
        className="relative h-5 shrink-0"
        style={{ width: `${connectorWidth}px` }}
        aria-hidden="true"
      >
        {depthGuides.map((hasLine, index) =>
          hasLine ? (
            <span
              key={index}
              className="absolute bottom-0 top-0 border-l-2 border-[color:var(--db-border-subtle)] opacity-100"
              style={{ left: `${index * connectorColumnWidth + 6}px` }}
            />
          ) : null,
        )}
        {!isRoot ? (
          <>
            <span
              className={`absolute top-0 border-l-2 border-[color:var(--db-border-subtle)] opacity-100 ${
                isLast ? "h-1/2" : "bottom-0"
              }`}
              style={{ left: `${currentConnectorLeft}px` }}
            />
            <span
              className="absolute top-1/2 w-2 border-t-2 border-[color:var(--db-border-subtle)] opacity-100"
              style={{ left: `${currentConnectorLeft}px` }}
            />
          </>
        ) : null}
      </span>
      <span className="db-text-subtle flex h-5 w-4 shrink-0 items-center justify-center text-[11px]">
        {isDirectory ? (expanded ? "▾" : "▸") : ""}
      </span>
      <span
        className="db-text-muted flex h-5 w-5 shrink-0 items-center justify-center text-[13px] group-hover:text-[var(--db-text-primary)]"
        title={entry?.kind ?? "root"}
      >
        {isDirectory ? (
          expanded ? <FaFolderOpen aria-label="Folder" /> : <FaFolder aria-label="Folder" />
        ) : (
          <Icon aria-label="File" />
        )}
      </span>
      <span className="ml-1.5 min-w-0 flex-1 truncate">{label}</span>
      {loading ? (
        <FaSyncAlt
          className="db-text-subtle ml-1.5 shrink-0 motion-safe:animate-spin"
          aria-label="Loading"
        />
      ) : null}
    </button>
  );
}

function ProjectContextMenu({
  state,
  project,
  onOpenFile,
  onRefreshProject,
  onPrompt,
  onCopyPath,
  onReveal,
  onDelete,
}: {
  state: ContextMenuState;
  project: WorkspaceProject;
  onOpenFile: (path: string) => void;
  onRefreshProject: () => void;
  onPrompt: (state: PromptState) => void;
  onCopyPath: (target: ProjectContextTarget) => void;
  onReveal: (target: ProjectContextTarget) => void;
  onDelete: (target: ProjectContextTarget) => void;
}) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState(() =>
    clampContextMenuPosition(state.x, state.y, 0, 0),
  );
  const entry = resolveTargetEntry(state.target, project);
  const isDirectory = entry.kind === "directory";
  const duplicateName = useMemo(() => buildDuplicateName(entry.name), [entry.name]);

  useLayoutEffect(() => {
    const rect = menuRef.current?.getBoundingClientRect();

    if (!rect) {
      return;
    }

    setPosition(clampContextMenuPosition(state.x, state.y, rect.width, rect.height));
  }, [state.x, state.y, state.target]);

  return (
    <div
      ref={menuRef}
      className="db-menu fixed z-[70] max-h-[calc(100vh-16px)] min-w-52 overflow-y-auto rounded-xl border p-1 shadow-[var(--db-shadow-strong)]"
      role="menu"
      style={{ left: position.left, top: position.top }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {!isDirectory ? (
        <ContextMenuButton
          label="Open"
          onClick={() => onOpenFile(entry.path)}
        />
      ) : null}
      {isDirectory ? (
        <>
          <ContextMenuButton
            label="New File"
            onClick={() =>
              onPrompt({
                action: "createFile",
                target: state.target,
                title: "New File",
                label: "File name",
                initialValue: "query.sql",
              })
            }
          />
          <ContextMenuButton
            label="New Folder"
            onClick={() =>
              onPrompt({
                action: "createFolder",
                target: state.target,
                title: "New Folder",
                label: "Folder name",
                initialValue: "queries",
              })
            }
          />
        </>
      ) : null}
      <ContextMenuSeparator />
      <ContextMenuButton
        label={isDirectory ? "Rename Folder" : "Rename File"}
        onClick={() =>
          onPrompt({
            action: "rename",
            target: state.target,
            title: isDirectory ? "Rename Folder" : "Rename File",
            label: "Name",
            initialValue: entry.name,
          })
        }
      />
      <ContextMenuButton
        label={isDirectory ? "Duplicate Folder" : "Duplicate File"}
        onClick={() =>
          onPrompt({
            action: "duplicate",
            target: state.target,
            title: isDirectory ? "Duplicate Folder" : "Duplicate File",
            label: "New name",
            initialValue: duplicateName,
          })
        }
      />
      <ContextMenuButton
        label={isDirectory ? "Delete Folder" : "Delete File"}
        danger
        onClick={() => onDelete(state.target)}
      />
      <ContextMenuSeparator />
      {isDirectory ? (
        <ContextMenuButton label="Refresh" onClick={onRefreshProject} />
      ) : null}
      <ContextMenuButton label="Copy Path" onClick={() => onCopyPath(state.target)} />
      <ContextMenuButton label="Reveal in System File Manager" onClick={() => onReveal(state.target)} />
    </div>
  );
}

export function clampContextMenuPosition(
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const margin = 8;
  const maxLeft = Math.max(margin, window.innerWidth - width - margin);
  const maxTop = Math.max(margin, window.innerHeight - height - margin);

  return {
    left: Math.min(Math.max(margin, x), maxLeft),
    top: Math.min(Math.max(margin, y), maxTop),
  };
}

function ContextMenuButton({
  label,
  danger = false,
  onClick,
}: {
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`db-menubar-item rounded-lg px-2 py-1.5 text-xs ${
        danger ? "text-[var(--db-danger)]" : ""
      }`}
      onClick={onClick}
    >
      <span>{label}</span>
    </button>
  );
}

function ContextMenuSeparator() {
  return <div className="mx-2 my-1 border-t border-[color:var(--db-border-strong)]" />;
}

function NamePromptDialog({
  title,
  label,
  value,
  error,
  onValueChange,
  onCancel,
  onSubmit,
}: {
  title: string;
  label: string;
  value: string;
  error?: string;
  onValueChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="absolute inset-0 z-[80] flex items-center justify-center bg-black/40 p-3">
      <form
        className="db-panel-muted w-full max-w-sm rounded-2xl border p-4 shadow-[var(--db-shadow-strong)]"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <h3 className="db-text-primary text-sm font-semibold">{title}</h3>
        <label className="db-text-muted mt-3 block text-[10px] font-semibold uppercase tracking-[0.18em]">
          {label}
          <input
            autoFocus
            className="db-input mt-2 w-full rounded-xl px-3 py-2 text-sm"
            value={value}
            onChange={(event) => onValueChange(event.target.value)}
          />
        </label>
        {error ? <p className="db-text-danger mt-2 text-xs">{error}</p> : null}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className="db-pill rounded-full px-3 py-1 text-xs"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="db-pill-accent rounded-full px-3 py-1 text-xs"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}

function TreeMessage({
  message,
  tone = "neutral",
}: {
  message: string;
  tone?: "neutral" | "error";
}) {
  return (
    <div
      className={`px-4 py-2 text-xs ${
        tone === "error" ? "db-text-danger" : "db-text-muted"
      }`}
    >
      {message}
    </div>
  );
}

function resolveTargetEntry(target: ProjectContextTarget, project: WorkspaceProject): ProjectEntry {
  if (target.kind === "node") {
    return target.entry;
  }

  return {
    name: project.name,
    path: project.rootPath,
    kind: "directory",
  };
}

function resolveFileIcon(entry?: ProjectEntry) {
  if (!entry || entry.kind === "directory") {
    return FaRegFolder;
  }

  const extension = getExtension(entry.name);

  if (["sql", "psql", "pgsql"].includes(extension)) {
    return FaDatabase;
  }

  if (["cql", "cypher", "json"].includes(extension)) {
    return FaFileCode;
  }

  if (["js", "jsx", "ts", "tsx"].includes(extension)) {
    return FaJs;
  }

  if (["md", "markdown"].includes(extension)) {
    return FaMarkdown;
  }

  if (["txt", "log"].includes(extension)) {
    return FaFileAlt;
  }

  return FaFile;
}

function getExtension(name: string) {
  const index = name.lastIndexOf(".");
  return index > -1 ? name.slice(index + 1).toLowerCase() : "";
}

function buildDuplicateName(name: string) {
  const dotIndex = name.lastIndexOf(".");

  if (dotIndex <= 0) {
    return `${name} copy`;
  }

  return `${name.slice(0, dotIndex)} copy${name.slice(dotIndex)}`;
}
