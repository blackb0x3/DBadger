import { type ComponentProps, type PointerEvent, type ReactNode, useRef } from "react";

import { ErrorBoundary } from "./ErrorBoundary";
import { QueryTabs } from "./QueryTabs";
import { ResultsPanel } from "./ResultsPanel";
import { SplitPane } from "./SplitPane";
import { ToolWindowFloatingLayer } from "./ToolWindowFloatingLayer";
import { ToolWindowHost } from "./ToolWindowHost";
import { databaseLabel } from "../lib/query";
import type {
  ToolWindowFloatingModalGeometry,
  ToolWindowRenderContext,
} from "../lib/toolWindows";
import type {
  AppSettings,
  ConnectionConfig,
  QueryTab,
  ToolWindowId,
  ToolWindowSide,
  ToolWindowTabDragSource,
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
  onSelectFloatingToolWindow: (modalId: string, id: ToolWindowId) => void;
  onToolWindowWidthCommit: (id: ToolWindowId, side: ToolWindowSide, width: number) => void;
  onCreateFloatingToolWindow: (
    id: ToolWindowId,
    geometry: Partial<ToolWindowFloatingModalGeometry>,
  ) => void;
  onMoveToolWindowToFloatingModal: (id: ToolWindowId, modalId: string) => void;
  onMoveFloatingToolWindowModal: (modalId: string, x: number, y: number) => void;
  onResizeFloatingToolWindowModal: (
    modalId: string,
    geometry: ToolWindowFloatingModalGeometry,
  ) => void;
  onRaiseFloatingToolWindowModal: (modalId: string) => void;
  onDockFloatingToolWindowModal: (modalId: string, side: ToolWindowSide) => void;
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
  onSelectFloatingToolWindow,
  onToolWindowWidthCommit,
  onCreateFloatingToolWindow,
  onMoveToolWindowToFloatingModal,
  onMoveFloatingToolWindowModal,
  onResizeFloatingToolWindowModal,
  onRaiseFloatingToolWindowModal,
  onDockFloatingToolWindowModal,
  onEditorResultsRatioCommit,
}: AppMainLayoutProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  function handleToolWindowTabPointerDown(
    source: ToolWindowTabDragSource,
    id: ToolWindowId,
    event: PointerEvent<HTMLButtonElement>,
  ) {
    if (event.button !== 0) {
      return;
    }

    const sourceGroupRect = event.currentTarget
      .closest("[data-tool-window-group]")
      ?.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;

    const handlePointerMove = (moveEvent: globalThis.PointerEvent) => {
      if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) >= 8) {
        moved = true;
      }
    };

    const handlePointerUp = (upEvent: globalThis.PointerEvent) => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);

      if (!moved) {
        return;
      }

      const targetModalId = getFloatingModalIdAtPoint(
        upEvent.clientX,
        upEvent.clientY,
      );
      if (
        targetModalId &&
        (source.kind !== "floating" || source.modalId !== targetModalId)
      ) {
        onMoveToolWindowToFloatingModal(id, targetModalId);
        return;
      }

      if (sourceGroupRect && isPointInsideRect(upEvent, sourceGroupRect)) {
        return;
      }

      const rootRect = rootRef.current?.getBoundingClientRect();
      const width = 360;
      const height = 420;
      const x = rootRect
        ? Math.min(
            Math.max(upEvent.clientX - rootRect.left - 24, 0),
            Math.max(0, rootRect.width - width),
          )
        : 80;
      const y = rootRect
        ? Math.min(
            Math.max(upEvent.clientY - rootRect.top - 16, 0),
            Math.max(0, rootRect.height - height),
          )
        : 72;

      onCreateFloatingToolWindow(id, { x, y, width, height });
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
  }

  return (
    <div ref={rootRef} className="db-surface-app relative h-full overflow-hidden">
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
                    onTabPointerDown={handleToolWindowTabPointerDown}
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
                    onTabPointerDown={handleToolWindowTabPointerDown}
                  />
                </div>
              </ErrorBoundary>
            </div>
          )}
        </div>
      </div>
      <ToolWindowFloatingLayer
        layout={settings.layout.toolWindows}
        context={toolWindowContext}
        onClose={onCloseToolWindow}
        onSelect={onSelectFloatingToolWindow}
        onMove={onMoveFloatingToolWindowModal}
        onResize={onResizeFloatingToolWindowModal}
        onRaise={onRaiseFloatingToolWindowModal}
        onDock={onDockFloatingToolWindowModal}
        onTabPointerDown={handleToolWindowTabPointerDown}
      />
    </div>
  );
}

function getFloatingModalIdAtPoint(clientX: number, clientY: number) {
  return document
    .elementsFromPoint(clientX, clientY)
    .map((element) =>
      element instanceof HTMLElement
        ? element.dataset.toolWindowFloatingModalId
        : undefined,
    )
    .find((id): id is string => typeof id === "string" && id.length > 0);
}

function isPointInsideRect(
  event: globalThis.PointerEvent,
  rect: DOMRect,
) {
  return (
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom
  );
}
