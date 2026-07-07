// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SchemaBrowser } from "../components/SchemaBrowser";
import type { ConnectionConfig, SchemaNode } from "../types";

const connection: ConnectionConfig = {
  id: "conn-1",
  name: "Main",
  kind: "postgresql",
  host: "localhost",
  port: 5432,
  database: "app",
  username: "user",
  password: "pass",
  ssl: false,
};

function schemaNode(
  label: string,
  kind: SchemaNode["kind"],
  leaf: boolean,
  path: string[],
  meta?: SchemaNode["meta"],
): SchemaNode {
  return {
    id: path.join(":"),
    label,
    kind,
    leaf,
    path,
    meta,
  };
}

describe("SchemaBrowser", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders a database kind icon for each connection row", () => {
    render(
      <SchemaBrowser
        connections={[connection]}
        activeConnectionId={connection.id}
        onActiveConnectionChange={vi.fn()}
        loadChildren={vi.fn()}
      />,
    );

    expect(screen.getByRole("img", { name: "PostgreSQL" })).toBeTruthy();
  });

  it("renders expanded schema nodes as a connector tree with field type labels", async () => {
    const loadChildren = vi.fn(
      async (_connection: ConnectionConfig, node?: SchemaNode): Promise<SchemaNode[]> => {
        if (!node) {
          return [schemaNode("public", "schema", false, ["app", "public"])];
        }
        if (node.kind === "schema") {
          return [schemaNode("users", "table", false, ["app", "public", "users"])];
        }
        if (node.kind === "table") {
          return [
            schemaNode("id", "column", true, ["app", "public", "users", "id"], {
              dataType: "integer",
              nullable: "false",
            }),
          ];
        }
        return [];
      },
    );

    const { container } = render(
      <SchemaBrowser
        connections={[connection]}
        activeConnectionId={connection.id}
        onActiveConnectionChange={vi.fn()}
        loadChildren={loadChildren}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /main/i }));
    fireEvent.click(await screen.findByRole("button", { name: /public/i }));
    fireEvent.click(await screen.findByRole("button", { name: /users/i }));

    expect(await screen.findByText("integer")).toBeTruthy();
    const idButton = screen.getByText("id").closest("button");
    if (!idButton) {
      throw new Error("Expected id field to render inside a tree row button.");
    }
    expect(container.querySelector(".border-l-2")).not.toBeNull();
    expect(container.querySelector(".border-t-2")).not.toBeNull();

    fireEvent.click(idButton);

    await waitFor(() => {
    expect(loadChildren).toHaveBeenCalledTimes(3);
    });
  });

  it("invalidates cached schema data when refreshing a connection", () => {
    const invalidateSchemaCache = vi.fn();

    render(
      <SchemaBrowser
        connections={[connection]}
        activeConnectionId={connection.id}
        onActiveConnectionChange={vi.fn()}
        loadChildren={vi.fn()}
        onInvalidateConnectionSchemaCache={invalidateSchemaCache}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));

    expect(invalidateSchemaCache).toHaveBeenCalledWith(connection.id);
  });

  it("uses shared compact button styles for refreshing connections", () => {
    render(
      <SchemaBrowser
        connections={[connection]}
        activeConnectionId={connection.id}
        onActiveConnectionChange={vi.fn()}
        loadChildren={vi.fn()}
      />,
    );

    const refreshButton = screen.getByRole("button", { name: /refresh/i });

    expect(refreshButton.classList.contains("db-button-secondary")).toBe(true);
    expect(refreshButton.classList.contains("db-button-compact")).toBe(true);
    expect(refreshButton.className).not.toContain("db-pill");
  });
});
