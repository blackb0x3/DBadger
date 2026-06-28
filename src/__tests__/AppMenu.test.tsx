// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppMenu } from "../components/AppMenu";
import type { MenuTabDefinition } from "../lib/commands/types";

const menuTabs: MenuTabDefinition[] = [
  {
    id: "file",
    label: "File",
    sections: [
      {
        items: [
          {
            kind: "submenu",
            id: "file.export",
            label: "Export",
            children: [
              {
                items: [
                  {
                    kind: "action",
                    id: "file.exportSettings",
                    commandId: "file.exportSettings",
                    label: "Settings Snapshot",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];

describe("AppMenu", () => {
  afterEach(() => {
    cleanup();
  });

  it("anchors nested submenus to their trigger item", () => {
    render(
      <AppMenu
        open
        onOpenChange={() => undefined}
        menuTabs={menuTabs}
        onSelectCommand={() => undefined}
      />,
    );

    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: /export/i }));

    const menus = screen.getAllByRole("menu");
    const submenu = menus[1];

    const backdrop = screen.getByRole("button", { name: /close application menu/i });

    expect(backdrop.classList.contains("fixed")).toBe(true);
    expect(backdrop.classList.contains("inset-0")).toBe(true);
    expect(backdrop.classList.contains("z-40")).toBe(true);
    expect(submenu?.classList.contains("absolute")).toBe(true);
    expect(submenu?.classList.contains("left-[calc(100%+0.25rem)]")).toBe(true);
    expect(submenu?.classList.contains("top-0")).toBe(true);
    expect(submenu?.parentElement?.classList.contains("relative")).toBe(true);
    expect(submenu?.parentElement?.classList.contains("overflow-visible")).toBe(true);
  });

  it("closes when the backdrop is pressed", () => {
    const onOpenChange = vi.fn();

    render(
      <AppMenu
        open
        onOpenChange={onOpenChange}
        menuTabs={menuTabs}
        onSelectCommand={() => undefined}
      />,
    );

    fireEvent.mouseDown(screen.getByRole("button", { name: /close application menu/i }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
