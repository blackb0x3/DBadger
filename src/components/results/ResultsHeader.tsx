import type { ResultExportPayload } from "../../lib/resultExport";
import type {
  JsonValue,
  QueryResultOutputFormat,
  QueryResultSet,
} from "../../types";
import { ResultsTabs } from "./ResultsTabs";
import { ResultsToolbar } from "./ResultsToolbar";

interface ResultsHeaderProps {
  resultSets: QueryResultSet[];
  hasLogs: boolean;
  activeView: "result" | "logs";
  activeResultSetId?: string;
  labelOverrides: Record<string, string>;
  editingTabId: string | null;
  shouldShowTabs: boolean;
  availableFormats: QueryResultOutputFormat[];
  selectedFormat: QueryResultOutputFormat | null;
  exportPayload: ResultExportPayload | null;
  executionTimeMs: number;
  summary?: { rows?: number | null; details?: JsonValue | null } | null;
  onSelectView: (viewId: string) => void;
  onStartEditing: (tabId: string) => void;
  onStopEditing: () => void;
  onSetLabelOverride: (tabId: string, value: string | null) => void;
  onSelectFormat?: (format: QueryResultOutputFormat) => void;
}

export function ResultsHeader({
  resultSets,
  hasLogs,
  activeView,
  activeResultSetId,
  labelOverrides,
  editingTabId,
  shouldShowTabs,
  availableFormats,
  selectedFormat,
  exportPayload,
  executionTimeMs,
  summary,
  onSelectView,
  onStartEditing,
  onStopEditing,
  onSetLabelOverride,
  onSelectFormat,
}: ResultsHeaderProps) {
  return (
    <div className="db-panel-soft border-b px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div
          className={`flex min-w-0 flex-1 items-center gap-2 ${
            shouldShowTabs
              ? "db-results-tabs-scroll overflow-x-auto overflow-y-hidden"
              : "overflow-hidden"
          }`}
        >
          <ResultsTabs
            resultSets={resultSets}
            hasLogs={hasLogs}
            activeView={activeView}
            activeResultSetId={activeResultSetId}
            labelOverrides={labelOverrides}
            editingTabId={editingTabId}
            shouldShowTabs={shouldShowTabs}
            onSelectView={onSelectView}
            onStartEditing={onStartEditing}
            onStopEditing={onStopEditing}
            onSetLabelOverride={onSetLabelOverride}
          />
        </div>

        <ResultsToolbar
          availableFormats={availableFormats}
          selectedFormat={selectedFormat}
          exportPayload={exportPayload}
          executionTimeMs={executionTimeMs}
          summary={summary}
          onSelectFormat={onSelectFormat}
        />
      </div>
    </div>
  );
}
