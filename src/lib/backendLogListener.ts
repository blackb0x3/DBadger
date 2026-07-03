import { attachLogger } from "@tauri-apps/plugin-log";

import { recordBackendLog } from "./diagnosticsLogs";
import { logger } from "./logger";

type DetachBackendLogger = () => void;

interface BackendLogRecord {
  level?: unknown;
  message?: unknown;
  timestamp?: unknown;
}

export async function attachBackendDiagnosticsLogListener(): Promise<
  DetachBackendLogger | undefined
> {
  try {
    return await attachLogger((record: BackendLogRecord) => {
      recordBackendLog(record);
    });
  } catch (error) {
    logger.warn("diagnostics.backendLog.attachFailed", { error });
    return undefined;
  }
}
