import { useCallback, useEffect, useRef, useState } from "react";

import type { ToolWindowSide } from "../types";

type MenuTabId = "file" | "edit" | "view" | "run" | "help";

interface MenuActionEntry {
  kind: "action";
  id: string;
  label: string;
  shortcut?: string;
  onSelect: () => void | Promise<unknown>;
  disabled?: boolean;
  checked?: boolean;
}

interface MenuSubmenuEntry {
  kind: "submenu";
  id: string;
  label: string;
  disabled?: boolean;
  children: MenuSection[];
}

type MenuEntry = MenuActionEntry | MenuSubmenuEntry;

interface MenuSection {
  title?: string;
  items: MenuEntry[];
}

interface MenuTabDefinition {
  id: MenuTabId;
  label: string;
  sections: MenuSection[];
}

interface AppMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onSave: () => Promise<boolean>;
  onSaveAs: () => Promise<boolean>;
  onSaveAll: () => Promise<number>;
  onExportSettings: () => Promise<void>;
  onNewTab: () => void;
  onCloseActiveTab: () => Promise<boolean>;
  hasActiveTab: boolean;
  onOpenConnections: () => void;
  onSettings: () => void;
  onAbout: () => void;
  onClose: () => void;
  onRunQuery: () => void;
  onCancelQuery: () => void;
  running: boolean;
  projectFilesOpen: boolean;
  projectFilesSide: ToolWindowSide;
  onToggleProjectFiles: () => void;
  onMoveProjectFiles: (side: ToolWindowSide) => void;
  databaseSchemasOpen: boolean;
  databaseSchemasSide: ToolWindowSide;
  onToggleDatabaseSchemas: () => void;
  onMoveDatabaseSchemas: (side: ToolWindowSide) => void;
}

const MENU_TAB_ORDER: MenuTabId[] = ["file", "edit", "view", "run", "help"];

export function AppMenu({
  open,
  onOpenChange,
  onOpenFile,
  onOpenFolder,
  onSave,
  onSaveAs,
  onSaveAll,
  onExportSettings,
  onNewTab,
  onCloseActiveTab,
  hasActiveTab,
  onOpenConnections,
  onSettings,
  onAbout,
  onClose,
  onRunQuery,
  onCancelQuery,
  running,
  projectFilesOpen,
  projectFilesSide,
  onToggleProjectFiles,
  onMoveProjectFiles,
  databaseSchemasOpen,
  databaseSchemasSide,
  onToggleDatabaseSchemas,
  onMoveDatabaseSchemas,
}: AppMenuProps) {
  const [activeTab, setActiveTab] = useState<MenuTabId>("file");
  const [submenuPath, setSubmenuPath] = useState<string[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef(new Map<MenuTabId, HTMLButtonElement>());
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());

  const menuTabs: MenuTabDefinition[] = [
    {
      id: "file",
      label: "File",
      sections: [
        {
          items: [
            {
              kind: "action",
              id: "file-new-query-tab",
              label: "New Query Tab",
              shortcut: "Ctrl+T",
              onSelect: onNewTab,
            },
            {
              kind: "action",
              id: "file-open-file",
              label: "Open File",
              shortcut: "Ctrl+O",
              onSelect: onOpenFile,
            },
            {
              kind: "action",
              id: "file-open-folder",
              label: "Open Folder",
              onSelect: onOpenFolder,
            },
          ],
        },
        {
          items: [
            {
              kind: "action",
              id: "file-save",
              label: "Save",
              shortcut: "Ctrl+S",
              onSelect: onSave,
              disabled: !hasActiveTab,
            },
            {
              kind: "action",
              id: "file-save-as",
              label: "Save As",
              shortcut: "Ctrl+Shift+S",
              onSelect: onSaveAs,
              disabled: !hasActiveTab,
            },
            {
              kind: "action",
              id: "file-save-all",
              label: "Save All",
              onSelect: onSaveAll,
              disabled: !hasActiveTab,
            },
          ],
        },
        {
          items: [
            {
              kind: "action",
              id: "file-open-connections",
              label: "Data Sources",
              onSelect: onOpenConnections,
            },
            {
              kind: "action",
              id: "file-settings",
              label: "Settings",
              shortcut: "Ctrl+Alt+S",
              onSelect: onSettings,
            },
          ],
        },
        {
          items: [
            {
              kind: "submenu",
              id: "file-export",
              label: "Export",
              children: [
                {
                  items: [
                    {
                      kind: "action",
                      id: "file-export-settings",
                      label: "Settings Snapshot",
                      onSelect: onExportSettings,
                    },
                  ],
                },
              ],
            },
            {
              kind: "action",
              id: "file-exit",
              label: "Exit",
              onSelect: onClose,
            },
          ],
        },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      sections: [
        {
          items: [
            {
              kind: "action",
              id: "edit-close-current-tab",
              label: "Close Current Tab",
              shortcut: "Ctrl+W",
              onSelect: onCloseActiveTab,
              disabled: !hasActiveTab,
            },
          ],
        },
      ],
    },
    {
      id: "view",
      label: "View",
      sections: [
        {
          items: [
            {
              kind: "submenu",
              id: "view-project-files",
              label: "Project Files",
              children: [
                {
                  items: [
                    {
                      kind: "action",
                      id: "view-project-files-toggle",
                      label: "Show Project Files",
                      onSelect: onToggleProjectFiles,
                      checked: projectFilesOpen,
                    },
                    {
                      kind: "action",
                      id: "view-project-files-left",
                      label: "Move Left",
                      onSelect: () => onMoveProjectFiles("left"),
                      disabled: projectFilesSide === "left",
                    },
                    {
                      kind: "action",
                      id: "view-project-files-right",
                      label: "Move Right",
                      onSelect: () => onMoveProjectFiles("right"),
                      disabled: projectFilesSide === "right",
                    },
                  ],
                },
              ],
            },
            {
              kind: "submenu",
              id: "view-database-schemas",
              label: "Database Schemas",
              children: [
                {
                  items: [
                    {
                      kind: "action",
                      id: "view-database-schemas-toggle",
                      label: "Show Database Schemas",
                      onSelect: onToggleDatabaseSchemas,
                      checked: databaseSchemasOpen,
                    },
                    {
                      kind: "action",
                      id: "view-database-schemas-left",
                      label: "Move Left",
                      onSelect: () => onMoveDatabaseSchemas("left"),
                      disabled: databaseSchemasSide === "left",
                    },
                    {
                      kind: "action",
                      id: "view-database-schemas-right",
                      label: "Move Right",
                      onSelect: () => onMoveDatabaseSchemas("right"),
                      disabled: databaseSchemasSide === "right",
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "run",
      label: "Run",
      sections: [
        {
          items: [
            {
              kind: "action",
              id: "run-query",
              label: "Run Query",
              shortcut: "Ctrl+Enter",
              onSelect: onRunQuery,
              disabled: running || !hasActiveTab,
            },
            {
              kind: "action",
              id: "cancel-query",
              label: "Cancel Query",
              onSelect: onCancelQuery,
              disabled: !running,
            },
          ],
        },
      ],
    },
    {
      id: "help",
      label: "Help",
      sections: [
        {
          items: [
            {
              kind: "action",
              id: "help-about",
              label: "About DBadger",
              onSelect: onAbout,
            },
          ],
        },
      ],
    },
  ];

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
  }, [open]);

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

  function invoke(action: () => void | Promise<unknown>) {
    closeMenu();
    void action();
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
    const currentIndex = MENU_TAB_ORDER.indexOf(activeTab);
    const nextIndex =
      (currentIndex + direction + MENU_TAB_ORDER.length) % MENU_TAB_ORDER.length;
    const nextTab = MENU_TAB_ORDER[nextIndex];

    setActiveTab(nextTab);
    setSubmenuPath([]);

    if (focusMenuItem) {
      focusFirstEntryForTab(nextTab);
      return;
    }

    focusTab(nextTab);
  }

  return (
    <div className={`relative z-20 ${open ? "flex min-w-0 flex-1" : ""}`} ref={menuRef}>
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
        <nav className="flex min-w-0 items-center gap-1" aria-label="Application menu" role="menubar">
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
                      case "Home":
                        event.preventDefault();
                        setActiveTab(MENU_TAB_ORDER[0]);
                        setSubmenuPath([]);
                        focusTab(MENU_TAB_ORDER[0]);
                        break;
                      case "End":
                        event.preventDefault();
                        setActiveTab(MENU_TAB_ORDER[MENU_TAB_ORDER.length - 1]);
                        setSubmenuPath([]);
                        focusTab(MENU_TAB_ORDER[MENU_TAB_ORDER.length - 1]);
                        break;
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
  onSelect: (action: () => void | Promise<unknown>) => void;
  onSwitchTab: (direction: 1 | -1, focusMenuItem?: boolean) => void;
  onCloseMenu: () => void;
  focusEntry: (entryId: string | undefined) => void;
  registerItemRef: (entryId: string, node: HTMLButtonElement | null) => void;
}) {
  const entries = flattenEntries(sections);
  const panelClassName =
    level === 0
      ? "db-menu absolute left-0 top-full z-50 mt-2 min-w-72 rounded-xl border py-1 shadow-[var(--db-shadow-strong)]"
      : "db-menu absolute left-full top-0 z-50 ml-1 min-w-64 rounded-xl border py-1 shadow-[var(--db-shadow-strong)]";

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
                  className="relative"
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

                      onSelect(entry.onSelect);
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

                          onSelect(entry.onSelect);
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
