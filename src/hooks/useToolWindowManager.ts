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
  ToolWindowId,
  ToolWindowLayoutState,
  ToolWindowSide,
} from "../types";

export function useToolWindowManager(
  toolWindows: ToolWindowLayoutState,
  onChange: (toolWindows: ToolWindowLayoutState) => void,
) {
  const toggleToolWindow = useCallback((id: ToolWindowId) => {
    onChange(toggleToolWindowState(toolWindows, id));
  }, [onChange, toolWindows]);

  const openToolWindow = useCallback((id: ToolWindowId) => {
    onChange(openToolWindowState(toolWindows, id));
  }, [onChange, toolWindows]);

  const closeToolWindow = useCallback((id: ToolWindowId) => {
    onChange(closeToolWindowState(toolWindows, id));
  }, [onChange, toolWindows]);

  const moveToolWindow = useCallback((id: ToolWindowId, side: ToolWindowSide) => {
    onChange(moveToolWindowState(toolWindows, id, side));
  }, [onChange, toolWindows]);

  const setActiveToolWindow = useCallback((side: ToolWindowSide, id: ToolWindowId) => {
    onChange(setActiveToolWindowState(toolWindows, side, id));
  }, [onChange, toolWindows]);

  const commitToolWindowWidth = useCallback((
    id: ToolWindowId,
    side: ToolWindowSide,
    width: number,
  ) => {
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
