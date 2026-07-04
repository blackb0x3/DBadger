import { useCallback } from "react";

import {
  commitToolWindowWidth as commitToolWindowWidthState,
  createFloatingToolWindowModal as createFloatingToolWindowModalState,
  dockFloatingToolWindowModal as dockFloatingToolWindowModalState,
  moveToolWindow as moveToolWindowState,
  moveFloatingToolWindowModal as moveFloatingToolWindowModalState,
  moveToolWindowToFloatingModal as moveToolWindowToFloatingModalState,
  openToolWindow as openToolWindowState,
  closeToolWindow as closeToolWindowState,
  raiseFloatingToolWindowModal as raiseFloatingToolWindowModalState,
  reorderToolWindowTab as reorderToolWindowTabState,
  resizeFloatingToolWindowModal as resizeFloatingToolWindowModalState,
  setActiveToolWindow as setActiveToolWindowState,
  setActiveFloatingToolWindow as setActiveFloatingToolWindowState,
  toggleToolWindow as toggleToolWindowState,
  type ToolWindowTabPlacement,
  type ToolWindowFloatingModalGeometry,
} from "../lib/toolWindows";
import type {
  ToolWindowDefaults,
  ToolWindowId,
  ToolWindowLayoutState,
  ToolWindowSide,
  ToolWindowTabDragSource,
} from "../types";
import { logger } from "../lib/logger";

export function useToolWindowManager(
  toolWindows: ToolWindowLayoutState,
  toolWindowDefaults: ToolWindowDefaults,
  onChange: (toolWindows: ToolWindowLayoutState) => void,
) {
  const toggleToolWindow = useCallback((id: ToolWindowId) => {
    logger.info("toolWindow.toggle", { id });
    onChange(toggleToolWindowState(toolWindows, id, toolWindowDefaults));
  }, [onChange, toolWindowDefaults, toolWindows]);

  const openToolWindow = useCallback((id: ToolWindowId) => {
    logger.info("toolWindow.open", { id });
    onChange(openToolWindowState(toolWindows, id, toolWindowDefaults));
  }, [onChange, toolWindowDefaults, toolWindows]);

  const closeToolWindow = useCallback((id: ToolWindowId) => {
    logger.info("toolWindow.close", { id });
    onChange(closeToolWindowState(toolWindows, id, toolWindowDefaults));
  }, [onChange, toolWindowDefaults, toolWindows]);

  const moveToolWindow = useCallback((id: ToolWindowId, side: ToolWindowSide) => {
    logger.info("toolWindow.move", { id, side });
    onChange(moveToolWindowState(toolWindows, id, side, toolWindowDefaults));
  }, [onChange, toolWindowDefaults, toolWindows]);

  const setActiveToolWindow = useCallback((side: ToolWindowSide, id: ToolWindowId) => {
    logger.debug("toolWindow.activate", { id, side });
    onChange(setActiveToolWindowState(toolWindows, side, id));
  }, [onChange, toolWindows]);

  const commitToolWindowWidth = useCallback((
    id: ToolWindowId,
    side: ToolWindowSide,
    width: number,
  ) => {
    logger.info("toolWindow.width.commit", { id, side, width });
    onChange(commitToolWindowWidthState(toolWindows, id, side, width));
  }, [onChange, toolWindows]);

  const createFloatingToolWindowModal = useCallback((
    id: ToolWindowId,
    geometry: Partial<ToolWindowFloatingModalGeometry>,
  ) => {
    const modalId = `floating-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    logger.info("toolWindow.float.create", { id, modalId });
    onChange(createFloatingToolWindowModalState(toolWindows, id, modalId, geometry));
  }, [onChange, toolWindows]);

  const moveToolWindowToFloatingModal = useCallback((
    id: ToolWindowId,
    modalId: string,
  ) => {
    logger.info("toolWindow.float.group", { id, modalId });
    onChange(moveToolWindowToFloatingModalState(toolWindows, id, modalId));
  }, [onChange, toolWindows]);

  const reorderToolWindowTab = useCallback((
    source: ToolWindowTabDragSource,
    id: ToolWindowId,
    targetId: ToolWindowId,
    placement: ToolWindowTabPlacement,
  ) => {
    logger.info("toolWindow.tab.reorder", {
      id,
      targetId,
      placement,
      sourceKind: source.kind,
      side: source.kind === "dock" ? source.side : undefined,
      modalId: source.kind === "floating" ? source.modalId : undefined,
    });
    onChange(reorderToolWindowTabState(
      toolWindows,
      source,
      id,
      targetId,
      placement,
    ));
  }, [onChange, toolWindows]);

  const setActiveFloatingToolWindow = useCallback((
    modalId: string,
    id: ToolWindowId,
  ) => {
    logger.debug("toolWindow.float.activate", { id, modalId });
    onChange(setActiveFloatingToolWindowState(toolWindows, modalId, id));
  }, [onChange, toolWindows]);

  const moveFloatingToolWindowModal = useCallback((
    modalId: string,
    x: number,
    y: number,
  ) => {
    logger.info("toolWindow.float.move", { modalId, x, y });
    onChange(moveFloatingToolWindowModalState(toolWindows, modalId, x, y));
  }, [onChange, toolWindows]);

  const resizeFloatingToolWindowModal = useCallback((
    modalId: string,
    geometry: ToolWindowFloatingModalGeometry,
  ) => {
    logger.info("toolWindow.float.resize", {
      modalId,
      width: geometry.width,
      height: geometry.height,
    });
    onChange(resizeFloatingToolWindowModalState(toolWindows, modalId, geometry));
  }, [onChange, toolWindows]);

  const raiseFloatingToolWindowModal = useCallback((modalId: string) => {
    logger.debug("toolWindow.float.raise", { modalId });
    onChange(raiseFloatingToolWindowModalState(toolWindows, modalId));
  }, [onChange, toolWindows]);

  const dockFloatingToolWindowModal = useCallback((
    modalId: string,
    side: ToolWindowSide,
  ) => {
    logger.info("toolWindow.float.dock", { modalId, side });
    onChange(dockFloatingToolWindowModalState(toolWindows, modalId, side));
  }, [onChange, toolWindows]);

  return {
    toggleToolWindow,
    openToolWindow,
    closeToolWindow,
    moveToolWindow,
    setActiveToolWindow,
    commitToolWindowWidth,
    createFloatingToolWindowModal,
    moveToolWindowToFloatingModal,
    reorderToolWindowTab,
    setActiveFloatingToolWindow,
    moveFloatingToolWindowModal,
    resizeFloatingToolWindowModal,
    raiseFloatingToolWindowModal,
    dockFloatingToolWindowModal,
  };
}
