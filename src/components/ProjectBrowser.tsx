import type { ProjectTreeNodeState } from "../hooks/useProjectWorkspace";
import type { ProjectEntry, WorkspaceProject } from "../types";

interface ProjectBrowserProps {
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
      <section className="rounded-[28px] border border-slate-900 bg-slate-950/60 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
              Project
            </p>
            <h3 className="mt-2 font-display text-lg text-slate-100">
              No folder open
            </h3>
          </div>
          <button
            type="button"
            className="rounded-full border border-amber-300/30 px-3 py-1 text-xs text-amber-200 transition hover:border-amber-200"
            onClick={onOpenProject}
          >
            Open folder
          </button>
        </div>
        <p className="mt-3 text-sm text-slate-500">
          Pick one directory to act as the active workspace project. Query files
          inside it can be opened into editor tabs.
        </p>
      </section>
    );
  }

  const rootState = treeState[project.rootPath];

  return (
    <section className="overflow-hidden rounded-[28px] border border-slate-900 bg-slate-950/60">
      <div className="border-b border-slate-900 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
              Project
            </p>
            <h3 className="mt-2 truncate font-display text-lg text-slate-100">
              {project.name}
            </h3>
            <p className="mt-2 truncate text-xs text-slate-500" title={project.rootPath}>
              {project.rootPath}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              className="rounded-full border border-slate-700 px-3 py-1 text-[11px] uppercase tracking-[0.14em] text-slate-300 transition hover:border-slate-500 hover:text-white"
              onClick={onOpenProject}
            >
              Replace
            </button>
            <button
              type="button"
              className="rounded-full border border-slate-700 px-3 py-1 text-[11px] uppercase tracking-[0.14em] text-slate-300 transition hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              onClick={onRefreshProject}
              disabled={rootState?.loading}
            >
              {rootState?.loading ? "Loading" : "Refresh"}
            </button>
            <button
              type="button"
              className="rounded-full border border-slate-700 px-3 py-1 text-[11px] uppercase tracking-[0.14em] text-slate-300 transition hover:border-rose-400 hover:text-rose-200"
              onClick={onCloseProject}
            >
              Close
            </button>
          </div>
        </div>
      </div>

      <div className="px-2 py-2">
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm text-slate-300 transition hover:bg-slate-900/80"
          onClick={() => onToggleNode()}
        >
          <span className="w-4 text-slate-600">
            {rootState?.expanded ? "▾" : "▸"}
          </span>
          <span className="inline-flex rounded-full border border-slate-800 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-500">
            root
          </span>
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
              className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm text-slate-300 transition hover:bg-slate-900/80"
              style={{ paddingLeft: `${depth * 14 + 12}px` }}
              onClick={() =>
                isDirectory ? onToggleNode(node) : onOpenFile(node.path)
              }
            >
              <span className="w-4 text-slate-600">
                {isDirectory ? (state?.expanded ? "▾" : "▸") : "•"}
              </span>
              <span className="inline-flex rounded-full border border-slate-800 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-500">
                {node.kind}
              </span>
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
        tone === "error" ? "text-rose-300" : "text-slate-500"
      }`}
    >
      {message}
    </div>
  );
}
