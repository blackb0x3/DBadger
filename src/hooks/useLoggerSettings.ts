import { useEffect } from "react";

import { logger, setDebugLoggingEnabled } from "../lib/logger";

export function useLoggerSettings(debugConsoleLogging: boolean) {
  useEffect(() => {
    setDebugLoggingEnabled(debugConsoleLogging);
    logger.info("diagnostics.logging.configured", { debugConsoleLogging });
  }, [debugConsoleLogging]);
}
