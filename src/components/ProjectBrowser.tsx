import type { ProjectTreeNodeState } from "../hooks/useProjectWorkspace";
import type { ProjectEntry, WorkspaceProject } from "../types";

export interface ProjectBrowserProps {
  project?: WorkspaceProject;
  treeState: Record<string, ProjectTreeNodeState>;
  onOpenProject: () => void;
  onCloseProject: () => void;
  onRefreshProject: () => void;
  onToggleNode: (node?: ProjectEntry) => void;
  onOpenFile: (path: string) => void;
}

export function ProjectBrowser({
  project,
  treeState,
  onOpenProject,
  onCloseProject,
  onRefreshProject,
  onToggleNode,
  onOpenFile,
}: ProjectBrowserProps) {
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

  const rootState = treeState[project.rootPath];

  return (
    <section className="db-panel-muted flex h-full flex-col overflow-hidden rounded-2xl border">
      <div className="border-b border-[color:var(--db-border-strong)] px-3 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="db-text-muted text-[10px] font-semibold uppercase tracking-[0.18em]">
              Project
            </p>
            <h3 className="db-text-primary mt-1.5 truncate font-display text-base">
              {project.name}
            </h3>
            <p className="db-text-muted mt-1.5 truncate text-[11px]" title={project.rootPath}>
              {project.rootPath}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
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
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-1.5 py-1.5">
        <button
          type="button"
          className="db-tree-button flex w-full items-center gap-1.5 rounded-xl px-2 py-1.5 text-left text-[13px] transition"
          onClick={() => onToggleNode()}
        >
          <span className="db-text-subtle w-3 text-[11px]">
            {rootState?.expanded ? "▾" : "▸"}
          </span>
          <NodeKindBadge kind="root" />
          <span className="truncate">{project.name}</span>
        </button>

        {rootState?.expanded ? (
          <div className="mt-1">
            <ProjectTree
              nodes={rootState.children}
              treeState={treeState}
              onToggleNode={onToggleNode}
              onOpenFile={onOpenFile}
              depth={1}
            />
            {rootState.loading ? <TreeMessage message="Loading…" /> : null}
            {rootState.error ? (
              <TreeMessage message={rootState.error} tone="error" />
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function ProjectTree({
  nodes,
  treeState,
  onToggleNode,
  onOpenFile,
  depth,
}: {
  nodes: ProjectEntry[];
  treeState: Record<string, ProjectTreeNodeState>;
  onToggleNode: (node?: ProjectEntry) => void;
  onOpenFile: (path: string) => void;
  depth: number;
}) {
  return (
    <div className="space-y-1">
      {nodes.map((node) => {
        const state = treeState[node.path];
        const isDirectory = node.kind === "directory";

        return (
          <div key={node.path}>
            <button
              type="button"
              className="db-tree-button flex w-full items-center gap-1.5 rounded-xl px-2 py-1.5 text-left text-[13px] transition"
              style={{ paddingLeft: `${depth * 12 + 10}px` }}
              onClick={() =>
                isDirectory ? onToggleNode(node) : onOpenFile(node.path)
              }
            >
              <span className="db-text-subtle w-3 text-[11px]">
                {isDirectory ? (state?.expanded ? "▾" : "▸") : "•"}
              </span>
              <NodeKindBadge kind={node.kind} />
              <span className="truncate">{node.name}</span>
            </button>

            {isDirectory && state?.expanded ? (
              <div className="mt-1">
                <ProjectTree
                  nodes={state.children}
                  treeState={treeState}
                  onToggleNode={onToggleNode}
                  onOpenFile={onOpenFile}
                  depth={depth + 1}
                />
                {state.loading ? <TreeMessage message="Loading…" /> : null}
                {state.error ? <TreeMessage message={state.error} tone="error" /> : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function NodeKindBadge({ kind }: { kind: "root" | ProjectEntry["kind"] }) {
  const label = kind === "directory" ? "dir" : kind === "file" ? "file" : "root";

  return (
    <span className="db-badge inline-flex min-w-8 justify-center rounded-full px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em]">
      {label}
    </span>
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
