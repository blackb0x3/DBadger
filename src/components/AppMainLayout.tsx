import type { ComponentProps, ReactNode } from "react";

import { ErrorBoundary } from "./ErrorBoundary";
import { QueryTabs } from "./QueryTabs";
import { ResultsPanel } from "./ResultsPanel";
import { SplitPane } from "./SplitPane";
import { ToolWindowHost } from "./ToolWindowHost";
import { databaseLabel } from "../lib/query";
import type { ToolWindowRenderContext } from "../lib/toolWindows";
import type {
  AppSettings,
  ConnectionConfig,
  QueryTab,
  ToolWindowId,
  ToolWindowSide,
} from "../types";

interface AppMainLayoutProps {
  appMenu: ReactNode;
  isAppMenuOpen: boolean;
  activeQueryTab?: QueryTab;
  activeQueryTabConnection?: ConnectionConfig;
  dirtyFileCount: number;
  loadingConnections: boolean;
  settings: AppSettings;
  toolWindowContext: ToolWindowRenderContext;
  queryTabsProps: ComponentProps<typeof QueryTabs>;
  resultsPanelProps: ComponentProps<typeof ResultsPanel>;
  onOpenSettings: () => void;
  onCloseApp: () => void;
  onCloseToolWindow: (id: ToolWindowId) => void;
  onSelectToolWindow: (side: ToolWindowSide, id: ToolWindowId) => void;
  onToolWindowWidthCommit: (id: ToolWindowId, side: ToolWindowSide, width: number) => void;
  onEditorResultsRatioCommit: (ratio: number) => void;
}

export function AppMainLayout({
  appMenu,
  isAppMenuOpen,
  activeQueryTab,
  activeQueryTabConnection,
  dirtyFileCount,
  loadingConnections,
  settings,
  toolWindowContext,
  queryTabsProps,
  resultsPanelProps,
  onOpenSettings,
  onCloseApp,
  onCloseToolWindow,
  onSelectToolWindow,
  onToolWindowWidthCommit,
  onEditorResultsRatioCommit,
}: AppMainLayoutProps) {
  return (
    <div className="db-surface-app relative h-full overflow-hidden">
      <div className="flex h-full flex-col">
        <header
          className={`db-header-bar relative ${
            isAppMenuOpen ? "z-50" : "z-10"
          } flex h-10 shrink-0 items-center gap-3 border-b px-3 backdrop-blur-xl`}
        >
          {isAppMenuOpen ? (
            <div className="flex min-w-0 flex-1 items-center">
              {appMenu}
            </div>
          ) : (
            <>
              {appMenu}
              <span className="db-kicker text-xs font-semibold uppercase tracking-[0.28em]">
                DBadger
              </span>
              <div className="flex min-w-0 flex-1 items-center justify-center gap-3">
                {activeQueryTab ? (
                  <span className="db-text-secondary truncate text-xs">
                    {activeQueryTab.title}
                    {activeQueryTabConnection ? (
                      <span className="db-text-subtle ml-1.5">
                        {databaseLabel(activeQueryTabConnection.kind)}
                      </span>
                    ) : null}
                  </span>
                ) : null}
                {dirtyFileCount > 0 ? (
                  <span className="rounded-full bg-[color:var(--db-accent-soft-bg)] px-2 py-0.5 text-[10px] font-semibold db-text-accent">
                    {dirtyFileCount} unsaved
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                className="db-text-secondary rounded-lg px-2 py-1 text-xs transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
                onClick={onOpenSettings}
              >
                Settings
              </button>
              <button
                type="button"
                className="db-text-secondary rounded-lg px-2 py-1 text-xs transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-danger)]"
                onClick={onCloseApp}
              >
                Close
              </button>
            </>
          )}
        </header>

        <div className="min-h-0 flex-1">
          {loadingConnections ? (
            <div className="db-frame flex h-full items-center justify-center border">
              <p className="db-text-muted text-sm">Loading connections…</p>
            </div>
          ) : (
            <div className="db-frame h-full overflow-hidden border">
              <ErrorBoundary>
                <div className="flex h-full min-w-0">
                  <ToolWindowHost
                    side="left"
                    layout={settings.layout.toolWindows}
                    context={toolWindowContext}
                    onClose={onCloseToolWindow}
                    onSelect={onSelectToolWindow}
                    onWidthCommit={onToolWindowWidthCommit}
                  />
                  <div className="min-h-0 min-w-0 flex-1">
                    <SplitPane
                      direction="vertical"
                      defaultRatio={settings.layout.editorResultsPaneRatio}
                      minPrimary={300}
                      minSecondary={220}
                      onRatioCommit={onEditorResultsRatioCommit}
                    >
                      <QueryTabs {...queryTabsProps} />
                      <ErrorBoundary>
                        <ResultsPanel {...resultsPanelProps} />
                      </ErrorBoundary>
                    </SplitPane>
                  </div>
                  <ToolWindowHost
                    side="right"
                    layout={settings.layout.toolWindows}
                    context={toolWindowContext}
                    onClose={onCloseToolWindow}
                    onSelect={onSelectToolWindow}
                    onWidthCommit={onToolWindowWidthCommit}
                  />
                </div>
              </ErrorBoundary>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
