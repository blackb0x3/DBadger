import { useEffect, useEffectEvent } from "react";

export function useGlobalKeyboardShortcuts({
  isModalOpen,
  onSave,
  onFindInFiles,
}: {
  isModalOpen: boolean;
  onSave: (mode: "save" | "saveAs" | "saveAll") => void;
  onFindInFiles: () => void;
}) {
  const handleSave = useEffectEvent(onSave);
  const handleFindInFiles = useEffectEvent(onFindInFiles);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isModalOpen || !(event.ctrlKey || event.metaKey)) {
        return;
      }

      const key = event.key.toLowerCase();

      if (key === "s") {
        event.preventDefault();
        if (event.altKey) {
          handleSave("saveAll");
          return;
        }
        if (event.shiftKey) {
          handleSave("saveAs");
          return;
        }
        handleSave("save");
        return;
      }

      if (key === "f" && event.shiftKey && !event.altKey) {
        event.preventDefault();
        handleFindInFiles();
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isModalOpen]);
}
