import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock @tauri-apps/plugin-fs before importing the module
vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppConfig: 1 },
  exists: vi.fn(),
  mkdir: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

import { loadConnections } from "../lib/connections";
import { exists, readTextFile } from "@tauri-apps/plugin-fs";

const mockExists = vi.mocked(exists);
const mockReadTextFile = vi.mocked(readTextFile);

describe("loadConnections", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns empty array when file does not exist", async () => {
    mockExists.mockResolvedValue(false);
    const result = await loadConnections();
    expect(result).toEqual([]);
  });

  it("parses valid stored connections", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        connections: [
          { id: "1", name: "Test", kind: "postgresql", host: "localhost", port: 5432, database: "test", username: "user", password: "pass", ssl: false },
        ],
      }),
    );
    const result = await loadConnections();
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe("Test");
  });

  it("normalizes MySQL SSL mode to preferred when missing", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({
        version: 1,
        connections: [
          {
            id: "mysql-1",
            name: "Local MySQL",
            kind: "mysql",
            host: "localhost",
            port: 3306,
            database: "app",
            username: "root",
            password: "secret",
          },
        ],
      }),
    );

    const result = await loadConnections();

    expect(result[0]).toMatchObject({
      kind: "mysql",
      sslMode: "preferred",
    });
  });

  it("returns empty array when version is missing", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({ connections: [{ id: "1", name: "Test", kind: "postgresql" }] }),
    );
    const result = await loadConnections();
    expect(result).toEqual([]);
  });

  it("returns empty array when connections is not an array", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({ version: 1, connections: "bad" }),
    );
    const result = await loadConnections();
    expect(result).toEqual([]);
  });

  it("returns empty array when connection entry is missing required fields", async () => {
    mockExists.mockResolvedValue(true);
    mockReadTextFile.mockResolvedValue(
      JSON.stringify({ version: 1, connections: [{ id: "1" }] }),
    );
    const result = await loadConnections();
    expect(result).toEqual([]);
  });
});
