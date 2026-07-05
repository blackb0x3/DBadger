// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useWindowClose } from "../hooks/useWindowClose";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type { AppSettings, QueryTab } from "../types";

const windowMocks = vi.hoisted(() => ({
  destroy: vi.fn(),
  onCloseRequested: vi.fn(),
  reload: vi.fn(),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    destroy: windowMocks.destroy,
    onCloseRequested: windowMocks.onCloseRequested,
  }),
}));

const dirtyTab: QueryTab = {
  id: "tab-1",
  title: "Dirty file",
  connectionId: "connection-1",
  query: "select 1;",
  source: {
    kind: "file",
    path: "/tmp/query.sql",
  },
  savedQuery: "select 0;",
};

function makeSettings(workspace: Partial<AppSettings["workspace"]> = {}): AppSettings {
  return {
    ...DEFAULT_APP_SETTINGS,
    workspace: {
      ...DEFAULT_APP_SETTINGS.workspace,
      confirmBeforeClosingDirtyTabs: false,
      confirmBeforeClosingWindow: false,
      ...workspace,
    },
  };
}

describe("useWindowClose", () => {
  beforeEach(() => {
    vi.stubGlobal("location", { reload: windowMocks.reload });
    windowMocks.destroy.mockResolvedValue(undefined);
    windowMocks.onCloseRequested.mockResolvedValue(vi.fn());
    vi.clearAllMocks();
  });

  it("prompts for unsaved changes when dirty file confirmation is enabled", async () => {
    const saveDirtyFileTabs = vi.fn().mockResolvedValue(true);
    const persistScratchpads = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() =>
      useWindowClose({
        dirtyFileTabs: [dirtyTab],
        settings: makeSettings({ confirmBeforeClosingDirtyTabs: true }),
        saveDirtyFileTabs,
        persistScratchpads,
      }),
    );

    await act(async () => {
      await result.current.requestControlledClose();
    });

    expect(result.current.windowCloseConfirmMode).toBe("unsavedChanges");
    expect(saveDirtyFileTabs).not.toHaveBeenCalled();
    expect(persistScratchpads).not.toHaveBeenCalled();
    expect(windowMocks.destroy).not.toHaveBeenCalled();
  });

  it("prompts for unsaved changes before reloading when dirty file confirmation is enabled", async () => {
    const saveDirtyFileTabs = vi.fn().mockResolvedValue(true);
    const persistScratchpads = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() =>
      useWindowClose({
        dirtyFileTabs: [dirtyTab],
        settings: makeSettings({ confirmBeforeClosingDirtyTabs: true }),
        saveDirtyFileTabs,
        persistScratchpads,
      }),
    );

    await act(async () => {
      await result.current.requestControlledReload();
    });

    expect(result.current.windowCloseConfirmMode).toBe("unsavedChanges");
    expect(result.current.windowCloseConfirmAction).toBe("reload");
    expect(saveDirtyFileTabs).not.toHaveBeenCalled();
    expect(persistScratchpads).not.toHaveBeenCalled();
    expect(windowMocks.reload).not.toHaveBeenCalled();
    expect(windowMocks.destroy).not.toHaveBeenCalled();
  });

  it("persists scratchpads and closes immediately when no confirmation is required", async () => {
    const saveDirtyFileTabs = vi.fn().mockResolvedValue(true);
    const persistScratchpads = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() =>
      useWindowClose({
        dirtyFileTabs: [],
        settings: makeSettings(),
        saveDirtyFileTabs,
        persistScratchpads,
      }),
    );

    await act(async () => {
      await result.current.requestControlledClose();
    });

    expect(saveDirtyFileTabs).not.toHaveBeenCalled();
    expect(persistScratchpads).toHaveBeenCalledOnce();
    expect(windowMocks.destroy).toHaveBeenCalledOnce();
  });

  it("saves dirty tabs before closing from the unsaved-changes prompt", async () => {
    const saveDirtyFileTabs = vi.fn().mockResolvedValue(true);
    const persistScratchpads = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() =>
      useWindowClose({
        dirtyFileTabs: [dirtyTab],
        settings: makeSettings({ confirmBeforeClosingDirtyTabs: true }),
        saveDirtyFileTabs,
        persistScratchpads,
      }),
    );

    await act(async () => {
      await result.current.requestControlledClose();
    });
    await act(async () => {
      await result.current.handleWindowCloseSave();
    });

    expect(saveDirtyFileTabs).toHaveBeenCalledOnce();
    expect(persistScratchpads).toHaveBeenCalledOnce();
    expect(windowMocks.destroy).toHaveBeenCalledOnce();
    expect(result.current.windowCloseConfirmMode).toBeNull();
  });

  it("saves dirty tabs before reloading from the unsaved-changes prompt", async () => {
    const saveDirtyFileTabs = vi.fn().mockResolvedValue(true);
    const persistScratchpads = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() =>
      useWindowClose({
        dirtyFileTabs: [dirtyTab],
        settings: makeSettings({ confirmBeforeClosingDirtyTabs: true }),
        saveDirtyFileTabs,
        persistScratchpads,
      }),
    );

    await act(async () => {
      await result.current.requestControlledReload();
    });
    await act(async () => {
      await result.current.handleWindowCloseSave();
    });

    expect(saveDirtyFileTabs).toHaveBeenCalledOnce();
    expect(persistScratchpads).toHaveBeenCalledOnce();
    expect(windowMocks.reload).toHaveBeenCalledOnce();
    expect(windowMocks.destroy).not.toHaveBeenCalled();
    expect(result.current.windowCloseConfirmMode).toBeNull();
  });

  it("discards dirty tabs before reloading from the unsaved-changes prompt", async () => {
    const saveDirtyFileTabs = vi.fn().mockResolvedValue(true);
    const persistScratchpads = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() =>
      useWindowClose({
        dirtyFileTabs: [dirtyTab],
        settings: makeSettings({ confirmBeforeClosingDirtyTabs: true }),
        saveDirtyFileTabs,
        persistScratchpads,
      }),
    );

    await act(async () => {
      await result.current.requestControlledReload();
    });
    await act(async () => {
      await result.current.handleWindowCloseDiscard();
    });

    expect(saveDirtyFileTabs).not.toHaveBeenCalled();
    expect(persistScratchpads).toHaveBeenCalledOnce();
    expect(windowMocks.reload).toHaveBeenCalledOnce();
    expect(windowMocks.destroy).not.toHaveBeenCalled();
    expect(result.current.windowCloseConfirmMode).toBeNull();
  });

  it("does not reload when the unsaved-changes prompt is cancelled", async () => {
    const saveDirtyFileTabs = vi.fn().mockResolvedValue(true);
    const persistScratchpads = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() =>
      useWindowClose({
        dirtyFileTabs: [dirtyTab],
        settings: makeSettings({ confirmBeforeClosingDirtyTabs: true }),
        saveDirtyFileTabs,
        persistScratchpads,
      }),
    );

    await act(async () => {
      await result.current.requestControlledReload();
    });
    act(() => {
      result.current.handleWindowCloseCancel();
    });

    expect(result.current.windowCloseConfirmMode).toBeNull();
    expect(saveDirtyFileTabs).not.toHaveBeenCalled();
    expect(persistScratchpads).not.toHaveBeenCalled();
    expect(windowMocks.reload).not.toHaveBeenCalled();
    expect(windowMocks.destroy).not.toHaveBeenCalled();
  });

  it("registers the Tauri close listener and prevents the native close event", async () => {
    const preventDefault = vi.fn();
    let closeHandler: ((event: { preventDefault: () => void }) => Promise<void>) | undefined;
    windowMocks.onCloseRequested.mockImplementation((handler) => {
      closeHandler = handler;
      return Promise.resolve(vi.fn());
    });

    renderHook(() =>
      useWindowClose({
        dirtyFileTabs: [dirtyTab],
        settings: makeSettings({ confirmBeforeClosingDirtyTabs: true }),
        saveDirtyFileTabs: vi.fn().mockResolvedValue(true),
        persistScratchpads: vi.fn().mockResolvedValue(true),
      }),
    );

    await vi.waitFor(() => {
      expect(closeHandler).toBeDefined();
    });
    await act(async () => {
      await closeHandler?.({ preventDefault });
    });

    expect(preventDefault).toHaveBeenCalledOnce();
  });
});
