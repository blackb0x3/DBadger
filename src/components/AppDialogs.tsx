import { AboutDialog } from "./AboutDialog";
import { ConnectionManager } from "./ConnectionManager";
import { KeyboardShortcutsDialog } from "./KeyboardShortcutsDialog";
import { NewQueryTabDialog } from "./NewQueryTabDialog";
import { QueryHistorySnapshotDialog } from "./QueryHistorySnapshotDialog";
import { SettingsPanel } from "./SettingsPanel";
import { ToastViewport } from "./ToastViewport";
import {
  WindowCloseConfirmDialog,
  type WindowCloseConfirmAction,
  type WindowCloseConfirmMode,
} from "./WindowCloseConfirmDialog";
import type { CommandShortcutSection } from "../lib/commands/types";
import type { SettingsActionId } from "../lib/settingsSchema";
import type {
  AppSettings,
  AppToast,
  ConnectionConfig,
  ConnectionTestResult,
  DatabaseKind,
  QueryHistoryEntry,
} from "../types";

interface AppDialogsProps {
  connections: ConnectionConfig[];
  keyboardShortcutSections: CommandShortcutSection[];
  settings: AppSettings;
  savingSettings: boolean;
  toasts: AppToast[];
  isAboutOpen: boolean;
  isConnectionManagerOpen: boolean;
  isKeyboardShortcutsOpen: boolean;
  isNewQueryTabOpen: boolean;
  isSettingsOpen: boolean;
  queryHistorySnapshotEntry: QueryHistoryEntry | null;
  windowCloseConfirmMode: WindowCloseConfirmMode | null;
  windowCloseConfirmAction: WindowCloseConfirmAction;
  dirtyFileCount: number;
  closingWindow: boolean;
  onCloseAbout: () => void;
  onCloseConnectionManager: () => void;
  onCloseKeyboardShortcuts: () => void;
  onCloseNewQueryTab: () => void;
  onCloseQueryHistorySnapshot: () => void;
  onCloseSettings: () => void;
  onCreateNewQueryTab: (kind: DatabaseKind) => void;
  onSaveSettings: (settings: AppSettings) => Promise<boolean>;
  onSettingsAction: (
    actionId: SettingsActionId,
    draftSettings: AppSettings,
  ) => Promise<AppSettings | void> | AppSettings | void;
  onSaveConnection: (connection: ConnectionConfig) => Promise<void>;
  onDeleteConnection: (connectionId: string) => Promise<void>;
  onTestConnection: (connection: ConnectionConfig) => Promise<ConnectionTestResult>;
  onNotify: (toast: Omit<AppToast, "id">) => void;
  onWindowCloseSave: () => void;
  onWindowCloseDiscard: () => void;
  onWindowCloseCancel: () => void;
  onDismissToast: (toastId: string) => void;
}

export function AppDialogs({
  connections,
  keyboardShortcutSections,
  settings,
  savingSettings,
  toasts,
  isAboutOpen,
  isConnectionManagerOpen,
  isKeyboardShortcutsOpen,
  isNewQueryTabOpen,
  isSettingsOpen,
  queryHistorySnapshotEntry,
  windowCloseConfirmMode,
  windowCloseConfirmAction,
  dirtyFileCount,
  closingWindow,
  onCloseAbout,
  onCloseConnectionManager,
  onCloseKeyboardShortcuts,
  onCloseNewQueryTab,
  onCloseQueryHistorySnapshot,
  onCloseSettings,
  onCreateNewQueryTab,
  onSaveSettings,
  onSettingsAction,
  onSaveConnection,
  onDeleteConnection,
  onTestConnection,
  onNotify,
  onWindowCloseSave,
  onWindowCloseDiscard,
  onWindowCloseCancel,
  onDismissToast,
}: AppDialogsProps) {
  return (
    <>
      <ConnectionManager
        open={isConnectionManagerOpen}
        connections={connections}
        onClose={onCloseConnectionManager}
        onSave={onSaveConnection}
        onDelete={onDeleteConnection}
        onTest={onTestConnection}
        onNotify={onNotify}
      />
      <SettingsPanel
        open={isSettingsOpen}
        settings={settings}
        saving={savingSettings}
        onClose={onCloseSettings}
        onSave={onSaveSettings}
        onAction={onSettingsAction}
      />
      <KeyboardShortcutsDialog
        open={isKeyboardShortcutsOpen}
        sections={keyboardShortcutSections}
        onClose={onCloseKeyboardShortcuts}
      />
      <NewQueryTabDialog
        open={isNewQueryTabOpen}
        connections={connections}
        onSelectDatabaseKind={onCreateNewQueryTab}
        onClose={onCloseNewQueryTab}
      />
      <AboutDialog
        open={isAboutOpen}
        onClose={onCloseAbout}
      />
      <QueryHistorySnapshotDialog
        open={queryHistorySnapshotEntry !== null}
        entry={queryHistorySnapshotEntry}
        settings={settings}
        onClose={onCloseQueryHistorySnapshot}
      />
      <WindowCloseConfirmDialog
        open={windowCloseConfirmMode !== null}
        mode={windowCloseConfirmMode ?? "confirmClose"}
        action={windowCloseConfirmAction}
        dirtyFileCount={dirtyFileCount}
        closing={closingWindow}
        onSave={onWindowCloseSave}
        onDiscard={onWindowCloseDiscard}
        onCancel={onWindowCloseCancel}
      />
      <ToastViewport
        toasts={toasts}
        onDismiss={onDismissToast}
        defaultSuccessDurationMs={settings.notifications.successToastDurationMs}
        defaultErrorDurationMs={settings.notifications.errorToastDurationMs}
      />
    </>
  );
}
