import {
  exportResultSet,
  getAvailableResultExportFormats,
} from "../resultExport";
import type { QueryResultSet, ResultExportFileFormat } from "../../types";
import type { ResultsCommandBridge } from "./types";

export function createResultsCommandBridge(options: {
  getActiveResultSet: () => QueryResultSet | undefined;
}): ResultsCommandBridge {
  const { getActiveResultSet } = options;

  return {
    canExport: (format: ResultExportFileFormat) => {
      const resultSet = getActiveResultSet();

      if (!resultSet) {
        return false;
      }

      return getAvailableResultExportFormats(resultSet).includes(format);
    },
    getActiveResultLabel: () => getActiveResultSet()?.label,
    export: async (format: ResultExportFileFormat) => {
      const resultSet = getActiveResultSet();

      if (!resultSet) {
        return undefined;
      }

      return exportResultSet(resultSet, format);
    },
  };
}
