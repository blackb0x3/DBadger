import { useCallback, useEffect, useRef, useState } from "react";

import type {
  MenuSection,
  MenuSubmenuEntry,
  MenuTabDefinition,
  MenuTabId,
} from "../lib/commands/types";

interface AppMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menuTabs: MenuTabDefinition[];
  onSelectCommand: (commandId: string) => void;
}

export function AppMenu({
  open,
  onOpenChange,
  menuTabs,
  onSelectCommand,
}: AppMenuProps) {
  const [activeTab, setActiveTab] = useState<MenuTabId>("file");
  const [submenuPath, setSubmenuPath] = useState<string[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef(new Map<MenuTabId, HTMLButtonElement>());
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const menuTabOrder = menuTabs.map((tab) => tab.id);

  const tabsById = Object.fromEntries(
    menuTabs.map((tab) => [tab.id, tab]),
  ) as Record<MenuTabId, MenuTabDefinition>;

  const closeMenu = useCallback(() => {
    setSubmenuPath([]);
    onOpenChange(false);
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) {
      setSubmenuPath([]);
      return;
    }

    const focusHandle = window.requestAnimationFrame(() => {
      tabRefs.current.get(activeTab)?.focus();
    });

    return () => {
      window.cancelAnimationFrame(focusHandle);
    };
  }, [open, activeTab]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        closeMenu();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeMenu();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeMenu, open]);

  function invoke(commandId: string) {
    closeMenu();
    onSelectCommand(commandId);
  }

  function openMenu(tab: MenuTabId) {
    setActiveTab(tab);
    setSubmenuPath([]);
    onOpenChange(true);
  }

  function focusEntry(entryId: string | undefined) {
    if (!entryId) {
      return;
    }

    window.requestAnimationFrame(() => {
      itemRefs.current.get(entryId)?.focus();
    });
  }

  function focusFirstEntryForTab(tabId: MenuTabId) {
    const firstEntry = flattenEntries(tabsById[tabId].sections).find(
      (entry) => !entry.disabled,
    );
    focusEntry(firstEntry?.id);
  }

  function focusTab(tabId: MenuTabId) {
    window.requestAnimationFrame(() => {
      tabRefs.current.get(tabId)?.focus();
    });
  }

  function switchTab(direction: 1 | -1, focusMenuItem = false) {
    const currentIndex = menuTabOrder.indexOf(activeTab);
    const nextIndex =
      (currentIndex + direction + menuTabOrder.length) % menuTabOrder.length;
    const nextTab = menuTabOrder[nextIndex];

    if (!nextTab) return;

    setActiveTab(nextTab);
    setSubmenuPath([]);

    if (focusMenuItem) {
      focusFirstEntryForTab(nextTab);
      return;
    }

    focusTab(nextTab);
  }

  return (
    <div className={`relative z-50 ${open ? "flex min-w-0 flex-1" : ""}`} ref={menuRef}>
      {!open ? (
        <button
          type="button"
          className="db-text-secondary flex h-8 w-8 items-center justify-center rounded-lg transition hover:bg-[color:var(--db-surface-hover)] hover:text-[var(--db-text-primary)]"
          onClick={() => openMenu("file")}
          aria-label="Open menu bar"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <line x1="3" y1="4.5" x2="15" y2="4.5" />
            <line x1="3" y1="9" x2="15" y2="9" />
            <line x1="3" y1="13.5" x2="15" y2="13.5" />
          </svg>
        </button>
      ) : (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default bg-transparent"
            aria-label="Close application menu"
            onMouseDown={(event) => {
              event.preventDefault();
              closeMenu();
            }}
          />
          <nav
            className="relative z-50 flex min-w-0 items-center gap-1"
            aria-label="Application menu"
            role="menubar"
          >
            {menuTabs.map((tab) => {
              const isActive = activeTab === tab.id;

              return (
                <div
                  key={tab.id}
                  className="relative"
                  onMouseEnter={() => {
                    setActiveTab(tab.id);
                    setSubmenuPath([]);
                  }}
                >
                  <button
                    ref={(node) => setTabRef(tabRefs.current, tab.id, node)}
                    type="button"
                    role="menuitem"
                    className={`db-menubar-tab ${isActive ? "db-menubar-tab-active" : ""}`}
                    aria-haspopup="menu"
                    aria-expanded={isActive}
                    onClick={() => {
                      if (isActive) {
                        closeMenu();
                        return;
                      }

                      setActiveTab(tab.id);
                      setSubmenuPath([]);
                    }}
                  onKeyDown={(event) => {
                    switch (event.key) {
                      case "ArrowRight":
                        event.preventDefault();
                        switchTab(1);
                        break;
                      case "ArrowLeft":
                        event.preventDefault();
                        switchTab(-1);
                        break;
                      case "Home": {
                        event.preventDefault();
                        const firstTab = menuTabOrder[0];
                        if (firstTab) { setActiveTab(firstTab); setSubmenuPath([]); focusTab(firstTab); }
                        break;
                      }
                      case "End": {
                        event.preventDefault();
                        const lastTab = menuTabOrder[menuTabOrder.length - 1];
                        if (lastTab) { setActiveTab(lastTab); setSubmenuPath([]); focusTab(lastTab); }
                        break;
                      }
                      case "ArrowDown":
                      case "Enter":
                      case " ":
                        event.preventDefault();
                        setActiveTab(tab.id);
                        setSubmenuPath([]);
                        focusFirstEntryForTab(tab.id);
                        break;
                      case "Escape":
                        event.preventDefault();
                        event.stopPropagation();
                        closeMenu();
                        break;
                      default:
                        break;
                    }
                  }}
                >
                  {tab.label}
                </button>

                {isActive ? (
                  <MenuPanel
                    sections={tab.sections}
                    level={0}
                    parentPath={[]}
                    parentTriggerId={undefined}
                    submenuPath={submenuPath}
                    setSubmenuPath={setSubmenuPath}
                    onSelect={invoke}
                    onSwitchTab={switchTab}
                    onCloseMenu={closeMenu}
                    focusEntry={focusEntry}
                    registerItemRef={(entryId, node) =>
                      setItemRef(itemRefs.current, entryId, node)
                    }
                  />
                ) : null}
              </div>
            );
            })}
          </nav>
        </>
      )}
    </div>
  );
}

function MenuPanel({
  sections,
  level,
  parentPath,
  parentTriggerId,
  submenuPath,
  setSubmenuPath,
  onSelect,
  onSwitchTab,
  onCloseMenu,
  focusEntry,
  registerItemRef,
}: {
  sections: MenuSection[];
  level: number;
  parentPath: string[];
  parentTriggerId?: string;
  submenuPath: string[];
  setSubmenuPath: React.Dispatch<React.SetStateAction<string[]>>;
  onSelect: (commandId: string) => void;
  onSwitchTab: (direction: 1 | -1, focusMenuItem?: boolean) => void;
  onCloseMenu: () => void;
  focusEntry: (entryId: string | undefined) => void;
  registerItemRef: (entryId: string, node: HTMLButtonElement | null) => void;
}) {
  const entries = flattenEntries(sections);
  const panelClassName =
    level === 0
      ? "db-menu absolute left-0 top-full z-50 mt-2 min-w-72 rounded-xl border py-1 shadow-[var(--db-shadow-strong)]"
      : "db-menu absolute left-[calc(100%+0.25rem)] top-0 z-50 min-w-64 rounded-xl border py-1 shadow-[var(--db-shadow-strong)]";

  function focusRelative(currentEntryId: string, direction: 1 | -1) {
    const enabledEntries = entries.filter((entry) => !entry.disabled);
    const currentIndex = enabledEntries.findIndex((entry) => entry.id === currentEntryId);

    if (enabledEntries.length === 0) {
      return;
    }

    const nextIndex =
      currentIndex === -1
        ? direction === 1
          ? 0
          : enabledEntries.length - 1
        : (currentIndex + direction + enabledEntries.length) % enabledEntries.length;

    focusEntry(enabledEntries[nextIndex]?.id);
  }

  function focusBoundary(direction: "start" | "end") {
    const enabledEntries = entries.filter((entry) => !entry.disabled);
    const target =
      direction === "start"
        ? enabledEntries[0]
        : enabledEntries[enabledEntries.length - 1];
    focusEntry(target?.id);
  }

  function openSubmenu(entry: MenuSubmenuEntry) {
    setSubmenuPath([...parentPath, entry.id]);
    const firstEntry = flattenEntries(entry.children).find((child) => !child.disabled);
    focusEntry(firstEntry?.id);
  }

  return (
    <div className={panelClassName} role="menu">
      {sections.map((section, sectionIndex) => (
        <div key={section.title ?? sectionIndex}>
          {sectionIndex > 0 ? (
            <div className="mx-2 my-1 border-t border-[color:var(--db-border-strong)]" />
          ) : null}
          {section.title ? (
            <div className="db-text-muted px-3 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.2em]">
              {section.title}
            </div>
          ) : null}
          <div className="space-y-0.5">
            {section.items.map((entry) => {
              const isSubmenu = entry.kind === "submenu";
              const submenuOpen =
                isSubmenu && hasPathPrefix(submenuPath, [...parentPath, entry.id]);

              return (
                <div
                  key={entry.id}
                  className="relative overflow-visible"
                  onMouseEnter={() => {
                    if (entry.disabled) {
                      return;
                    }

                    if (entry.kind === "submenu") {
                      setSubmenuPath([...parentPath, entry.id]);
                      return;
                    }

                    setSubmenuPath(parentPath);
                  }}
                >
                  <button
                    ref={(node) => registerItemRef(entry.id, node)}
                    type="button"
                    role="menuitem"
                    className={`db-menubar-item ${submenuOpen ? "db-menubar-item-active" : ""}`}
                    disabled={entry.disabled}
                    aria-haspopup={entry.kind === "submenu" ? "menu" : undefined}
                    aria-expanded={entry.kind === "submenu" ? submenuOpen : undefined}
                    onFocus={() => {
                      if (entry.disabled) {
                        return;
                      }

                      if (entry.kind === "submenu") {
                        setSubmenuPath([...parentPath, entry.id]);
                        return;
                      }

                      setSubmenuPath(parentPath);
                    }}
                    onClick={() => {
                      if (entry.kind === "submenu") {
                        openSubmenu(entry);
                        return;
                      }

                      onSelect(entry.commandId);
                    }}
                    onKeyDown={(event) => {
                      switch (event.key) {
                        case "ArrowDown":
                          event.preventDefault();
                          focusRelative(entry.id, 1);
                          break;
                        case "ArrowUp":
                          event.preventDefault();
                          focusRelative(entry.id, -1);
                          break;
                        case "Home":
                          event.preventDefault();
                          focusBoundary("start");
                          break;
                        case "End":
                          event.preventDefault();
                          focusBoundary("end");
                          break;
                        case "ArrowRight":
                          event.preventDefault();
                          if (entry.kind === "submenu") {
                            openSubmenu(entry);
                            break;
                          }

                          if (level === 0) {
                            onSwitchTab(1, true);
                          }
                          break;
                        case "ArrowLeft":
                          event.preventDefault();
                          if (level === 0) {
                            onSwitchTab(-1, true);
                            break;
                          }

                          setSubmenuPath(parentPath.slice(0, -1));
                          focusEntry(parentTriggerId);
                          break;
                        case "Enter":
                        case " ":
                          event.preventDefault();
                          if (entry.kind === "submenu") {
                            openSubmenu(entry);
                            break;
                          }

                          onSelect(entry.commandId);
                          break;
                        case "Escape":
                          event.preventDefault();
                          event.stopPropagation();
                          if (level === 0) {
                            onCloseMenu();
                            break;
                          }

                          setSubmenuPath(parentPath.slice(0, -1));
                          focusEntry(parentTriggerId);
                          break;
                        case "Tab":
                          onCloseMenu();
                          break;
                        default:
                          break;
                      }
                    }}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="db-text-subtle inline-flex h-4 w-4 shrink-0 items-center justify-center text-xs"
                      >
                        {entry.kind === "action" && entry.checked ? "✓" : ""}
                      </span>
                      <span className="truncate">{entry.label}</span>
                    </span>
                    <span className="db-text-subtle ml-4 flex shrink-0 items-center gap-2 text-[11px]">
                      {entry.kind === "action" && entry.shortcut ? (
                        <span>{entry.shortcut}</span>
                      ) : null}
                      {entry.kind === "submenu" ? <span aria-hidden="true">›</span> : null}
                    </span>
                  </button>

                  {entry.kind === "submenu" && submenuOpen ? (
                    <MenuPanel
                      sections={entry.children}
                      level={level + 1}
                      parentPath={[...parentPath, entry.id]}
                      parentTriggerId={entry.id}
                      submenuPath={submenuPath}
                      setSubmenuPath={setSubmenuPath}
                      onSelect={onSelect}
                      onSwitchTab={onSwitchTab}
                      onCloseMenu={onCloseMenu}
                      focusEntry={focusEntry}
                      registerItemRef={registerItemRef}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function flattenEntries(sections: MenuSection[]) {
  return sections.flatMap((section) => section.items);
}

function hasPathPrefix(path: string[], prefix: string[]) {
  return prefix.every((segment, index) => path[index] === segment);
}

function setItemRef(
  registry: Map<string, HTMLButtonElement>,
  entryId: string,
  node: HTMLButtonElement | null,
) {
  if (node) {
    registry.set(entryId, node);
    return;
  }

  registry.delete(entryId);
}

function setTabRef(
  registry: Map<MenuTabId, HTMLButtonElement>,
  tabId: MenuTabId,
  node: HTMLButtonElement | null,
) {
  if (node) {
    registry.set(tabId, node);
    return;
  }

  registry.delete(tabId);
}
