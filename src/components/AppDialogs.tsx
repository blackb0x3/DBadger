import { AboutDialog } from "./AboutDialog";
import { ConnectionManager } from "./ConnectionManager";
import { KeyboardShortcutsDialog } from "./KeyboardShortcutsDialog";
import { SettingsPanel } from "./SettingsPanel";
import { ToastViewport } from "./ToastViewport";
import {
  WindowCloseConfirmDialog,
  type WindowCloseConfirmMode,
} from "./WindowCloseConfirmDialog";
import type { CommandShortcutSection } from "../lib/commands/types";
import type {
  AppSettings,
  AppToast,
  ConnectionConfig,
  ConnectionTestResult,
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
  isSettingsOpen: boolean;
  windowCloseConfirmMode: WindowCloseConfirmMode | null;
  dirtyFileCount: number;
  closingWindow: boolean;
  onCloseAbout: () => void;
  onCloseConnectionManager: () => void;
  onCloseKeyboardShortcuts: () => void;
  onCloseSettings: () => void;
  onSaveSettings: (settings: AppSettings) => Promise<boolean>;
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
  isSettingsOpen,
  windowCloseConfirmMode,
  dirtyFileCount,
  closingWindow,
  onCloseAbout,
  onCloseConnectionManager,
  onCloseKeyboardShortcuts,
  onCloseSettings,
  onSaveSettings,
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
      />
      <KeyboardShortcutsDialog
        open={isKeyboardShortcutsOpen}
        sections={keyboardShortcutSections}
        onClose={onCloseKeyboardShortcuts}
      />
      <AboutDialog
        open={isAboutOpen}
        onClose={onCloseAbout}
      />
      <WindowCloseConfirmDialog
        open={windowCloseConfirmMode !== null}
        mode={windowCloseConfirmMode ?? "confirmClose"}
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
