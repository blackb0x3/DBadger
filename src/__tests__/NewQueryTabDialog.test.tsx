import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NewQueryTabDialog } from "../components/NewQueryTabDialog";
import type { ConnectionConfig } from "../types";

const connections: ConnectionConfig[] = [
  {
    id: "pg-1",
    name: "Primary Postgres",
    kind: "postgresql",
    host: "localhost",
    port: 5432,
    database: "app",
    username: "postgres",
    password: "",
    ssl: false,
  },
  {
    id: "mongo-1",
    name: "Analytics Mongo",
    kind: "mongodb",
    connectionString: "mongodb://localhost:27017",
  },
  {
    id: "mongo-2",
    name: "Archive Mongo",
    kind: "mongodb",
    connectionString: "mongodb://localhost:27018",
  },
];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("NewQueryTabDialog", () => {
  it("renders all database types with connection metadata", () => {
    render(
      <NewQueryTabDialog
        open
        connections={connections}
        onSelectDatabaseKind={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole("dialog", { name: "New Query Tab" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /PostgreSQL/ })).toBeTruthy();
    expect(screen.getByText("Primary Postgres")).toBeTruthy();
    expect(screen.getByRole("button", { name: /MongoDB/ })).toBeTruthy();
    expect(screen.getByText("2 saved connections")).toBeTruthy();
    expect(screen.getByText("Analytics Mongo")).toBeTruthy();
    expect(screen.getByRole("button", { name: /MySQL \/ MariaDB/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /SQLite/ })).toBeTruthy();
    expect(screen.getAllByText("No saved connection")).toHaveLength(4);
  });

  it("selecting a type calls creation with that database kind", () => {
    const onSelectDatabaseKind = vi.fn();
    render(
      <NewQueryTabDialog
        open
        connections={connections}
        onSelectDatabaseKind={onSelectDatabaseKind}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /MongoDB/ }));

    expect(onSelectDatabaseKind).toHaveBeenCalledWith("mongodb");
  });

  it("cancel closes without creating a tab", () => {
    const onClose = vi.fn();
    const onSelectDatabaseKind = vi.fn();
    render(
      <NewQueryTabDialog
        open
        connections={connections}
        onSelectDatabaseKind={onSelectDatabaseKind}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(onSelectDatabaseKind).not.toHaveBeenCalled();
  });
});
