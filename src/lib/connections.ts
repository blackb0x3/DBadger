import {
  BaseDirectory,
  exists,
  mkdir,
  readTextFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";

import type { ConnectionConfig, StoredConnections } from "../types";

const CONNECTIONS_DIR = "dbadger";
const CONNECTIONS_FILE = `${CONNECTIONS_DIR}/connections.json`;

const EMPTY_STORE: StoredConnections = {
  version: 1,
  connections: [],
};

export async function loadConnections(): Promise<ConnectionConfig[]> {
  await ensureStorageDir();
  const hasConnectionsFile = await exists(CONNECTIONS_FILE, {
    baseDir: BaseDirectory.AppConfig,
  });

  if (!hasConnectionsFile) {
    await writeTextFile(
      CONNECTIONS_FILE,
      JSON.stringify(EMPTY_STORE, null, 2),
      { baseDir: BaseDirectory.AppConfig },
    );
    return [];
  }

  const raw = await readTextFile(CONNECTIONS_FILE, {
    baseDir: BaseDirectory.AppConfig,
  });
  const parsed = JSON.parse(raw) as StoredConnections;

  return Array.isArray(parsed.connections) ? parsed.connections : [];
}

export async function saveConnections(
  connections: ConnectionConfig[],
): Promise<void> {
  await ensureStorageDir();
  const payload: StoredConnections = {
    version: 1,
    connections,
  };

  await writeTextFile(CONNECTIONS_FILE, JSON.stringify(payload, null, 2), {
    baseDir: BaseDirectory.AppConfig,
  });
}

async function ensureStorageDir() {
  await mkdir(CONNECTIONS_DIR, {
    baseDir: BaseDirectory.AppConfig,
    recursive: true,
  });
}
