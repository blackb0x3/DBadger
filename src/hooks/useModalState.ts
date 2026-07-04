import { useState } from "react";

export function useModalState() {
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isConnectionManagerOpen, setIsConnectionManagerOpen] = useState(false);
  const [isKeyboardShortcutsOpen, setIsKeyboardShortcutsOpen] = useState(false);
  const [isNewQueryTabOpen, setIsNewQueryTabOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [windowCloseConfirmMode, setWindowCloseConfirmMode] = useState<
    "confirmClose" | "unsavedChanges" | null
  >(null);
  const [closingWindow, setClosingWindow] = useState(false);

  const isModalOpen =
    isAboutOpen ||
    isConnectionManagerOpen ||
    isKeyboardShortcutsOpen ||
    isNewQueryTabOpen ||
    isSettingsOpen ||
    windowCloseConfirmMode !== null;

  return {
    isAboutOpen,
    setIsAboutOpen,
    isConnectionManagerOpen,
    setIsConnectionManagerOpen,
    isKeyboardShortcutsOpen,
    setIsKeyboardShortcutsOpen,
    isNewQueryTabOpen,
    setIsNewQueryTabOpen,
    isSettingsOpen,
    setIsSettingsOpen,
    windowCloseConfirmMode,
    setWindowCloseConfirmMode,
    closingWindow,
    setClosingWindow,
    isModalOpen,
  };
}
