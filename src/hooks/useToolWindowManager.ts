import { useCallback } from "react";

import {
  commitToolWindowWidth as commitToolWindowWidthState,
  moveToolWindow as moveToolWindowState,
  openToolWindow as openToolWindowState,
  closeToolWindow as closeToolWindowState,
  setActiveToolWindow as setActiveToolWindowState,
  toggleToolWindow as toggleToolWindowState,
} from "../lib/toolWindows";
import type {
  ToolWindowDefaults,
  ToolWindowId,
  ToolWindowLayoutState,
  ToolWindowSide,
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

  return {
    toggleToolWindow,
    openToolWindow,
    closeToolWindow,
    moveToolWindow,
    setActiveToolWindow,
    commitToolWindowWidth,
  };
}
