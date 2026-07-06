// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppDialogs } from "../components/AppDialogs";
import { SettingsPanel } from "../components/SettingsPanel";
import { DEFAULT_APP_SETTINGS } from "../lib/settings";
import type { SettingsActionId } from "../lib/settingsSchema";
import type { AppSettings } from "../types";

const settingsActions: Array<{
  id: SettingsActionId;
  label: string;
  description: string;
}> = [
  {
    id: "queryHistory.clear",
    label: "Clear Query History",
    description: "Delete local history entries and stored result snapshots.",
  },
  {
    id: "recentFiles.clear",
    label: "Clear recent files",
    description: "Delete the recent file list.",
  },
  {
    id: "recentProjects.clear",
    label: "Clear recent projects",
    description: "Delete the recent project list.",
  },
  {
    id: "scratchpad.clear",
    label: "Clear saved scratchpad session",
    description: "Delete the scratchpad session restored at startup.",
  },
  {
    id: "schemaCache.clear",
    label: "Clear schema and completion caches",
    description: "Clear cached schema/completion state for all connections.",
  },
  {
    id: "settings.export.preferences",
    label: "Export preferences",
    description: "Export preference settings only.",
  },
  {
    id: "settings.export.preferencesAndLibraries",
    label: "Export preferences and libraries",
    description: "Export preferences plus app snippets and non-secret variables.",
  },
  {
    id: "settings.export.fullBackup",
    label: "Export full local backup",
    description:
      "Export preferences, session, layout, history, snippets, and non-secret variables.",
  },
  {
    id: "settings.import",
    label: "Import settings or backup",
    description: "Import a DBadger preferences export or full local backup.",
  },
];

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderSettingsPanel({
  settings = DEFAULT_APP_SETTINGS,
  saving = false,
  onSave = vi.fn(async () => true),
  onAction = vi.fn(),
}: {
  settings?: AppSettings;
  saving?: boolean;
  onSave?: (settings: AppSettings) => Promise<boolean>;
  onAction?: (
    actionId: SettingsActionId,
    draftSettings: AppSettings,
  ) => AppSettings | Promise<AppSettings | void> | void;
} = {}) {
  return render(
    <SettingsPanel
      open
      settings={settings}
      saving={saving}
      onClose={vi.fn()}
      onSave={onSave}
      onAction={onAction}
    />,
  );
}

function renderAppDialogs({
  savingSettings = false,
  onSettingsAction = vi.fn(),
}: {
  savingSettings?: boolean;
  onSettingsAction?: (
    actionId: SettingsActionId,
    draftSettings: AppSettings,
  ) => AppSettings | Promise<AppSettings | void> | void;
} = {}) {
  return render(
    <AppDialogs
      connections={[]}
      keyboardShortcutSections={[]}
      settings={DEFAULT_APP_SETTINGS}
      savingSettings={savingSettings}
      toasts={[]}
      isAboutOpen={false}
      isConnectionManagerOpen={false}
      isKeyboardShortcutsOpen={false}
      isNewQueryTabOpen={false}
      isSettingsOpen
      queryHistorySnapshotEntry={null}
      windowCloseConfirmMode={null}
      windowCloseConfirmAction="close"
      dirtyFileCount={0}
      closingWindow={false}
      onCloseAbout={vi.fn()}
      onCloseConnectionManager={vi.fn()}
      onCloseKeyboardShortcuts={vi.fn()}
      onCloseNewQueryTab={vi.fn()}
      onCloseQueryHistorySnapshot={vi.fn()}
      onCloseSettings={vi.fn()}
      onCreateNewQueryTab={vi.fn()}
      onSaveSettings={vi.fn(async () => true)}
      onSettingsAction={onSettingsAction}
      onSaveConnection={vi.fn(async () => undefined)}
      onDeleteConnection={vi.fn(async () => undefined)}
      onTestConnection={vi.fn(async () => ({
        success: true,
        message: "ok",
      }))}
      onNotify={vi.fn()}
      onWindowCloseSave={vi.fn()}
      onWindowCloseDiscard={vi.fn()}
      onWindowCloseCancel={vi.fn()}
      onDismissToast={vi.fn()}
    />,
  );
}

function openSettingsPage(pageName: string) {
  fireEvent.click(screen.getByRole("button", { name: pageName }));
}

describe("SettingsPanel actions", () => {
  it("renders local-data action rows and forwards action ids with the current draft through AppDialogs", () => {
    const onSettingsAction = vi.fn();
    renderAppDialogs({ onSettingsAction });

    openSettingsPage("Layout");
    fireEvent.click(screen.getByRole("checkbox", {
      name: "Open Project files on startup",
    }));
    fireEvent.change(screen.getByRole("combobox", {
      name: "Project files default side",
    }), {
      target: { value: "right" },
    });

    openSettingsPage("Local Data and Privacy");

    for (const action of settingsActions) {
      expect(screen.getByText(action.description)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: action.label }));
    }

    expect(onSettingsAction).toHaveBeenCalledTimes(settingsActions.length);
    expect(onSettingsAction.mock.calls.map((call) => call[0])).toEqual(
      settingsActions.map((action) => action.id),
    );

    for (const [, draftSettings] of onSettingsAction.mock.calls) {
      expect(
        draftSettings.layout.toolWindowDefaults.projectFiles.openOnStartup,
      ).toBe(false);
      expect(draftSettings.layout.toolWindowDefaults.projectFiles.defaultSide).toBe(
        "right",
      );
    }
  });

  it("disables import and export action buttons while saving", () => {
    renderSettingsPanel({ saving: true });

    openSettingsPage("Local Data and Privacy");

    for (const action of settingsActions.slice(5)) {
      expect(screen.getByRole("button", { name: action.label })).toHaveProperty(
        "disabled",
        true,
      );
    }
  });
});

describe("SettingsPanel tool-window defaults", () => {
  it("saves changes from the defaults table to the matching settings paths", () => {
    const onSave = vi.fn<(settings: AppSettings) => Promise<boolean>>(
      async () => true,
    );
    renderSettingsPanel({ onSave });

    openSettingsPage("Layout");

    fireEvent.click(screen.getByRole("checkbox", {
      name: "Open Find + Replace on startup",
    }));
    fireEvent.change(screen.getByRole("combobox", {
      name: "Database schemas default side",
    }), {
      target: { value: "right" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(onSave).toHaveBeenCalledOnce();
    const savedSettings = onSave.mock.calls[0]?.[0];
    expect(savedSettings?.layout.toolWindowDefaults.searchResults.openOnStartup)
      .toBe(true);
    expect(savedSettings?.layout.toolWindowDefaults.databaseSchemas.defaultSide)
      .toBe("right");
    expect(savedSettings?.layout.toolWindowDefaults.projectFiles).toEqual(
      DEFAULT_APP_SETTINGS.layout.toolWindowDefaults.projectFiles,
    );
  });
});
