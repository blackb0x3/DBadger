import { useState } from "react";

import type { JsonValue, QueryResultOutputFormat } from "../../types";
import type { ResultExportPayload } from "../../lib/resultExport";

interface ResultsToolbarProps {
  availableFormats: QueryResultOutputFormat[];
  selectedFormat: QueryResultOutputFormat | null;
  exportPayload: ResultExportPayload | null;
  executionTimeMs: number;
  summary?: { rows?: number | null; details?: JsonValue | null } | null;
  onSelectFormat?: (format: QueryResultOutputFormat) => void;
}

export function ResultsToolbar({
  availableFormats,
  selectedFormat,
  exportPayload,
  executionTimeMs,
  summary,
  onSelectFormat,
}: ResultsToolbarProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
      {availableFormats.length > 1 && onSelectFormat ? (
        <FormatToggle
          formats={availableFormats}
          selectedFormat={selectedFormat}
          onSelectFormat={onSelectFormat}
        />
      ) : null}
      {exportPayload ? (
        <CopyButtons csvText={exportPayload.csvText} jsonText={exportPayload.jsonText} />
      ) : null}
      <ResultMeta executionTimeMs={executionTimeMs} summary={summary} />
    </div>
  );
}

function FormatToggle({
  formats,
  selectedFormat,
  onSelectFormat,
}: {
  formats: QueryResultOutputFormat[];
  selectedFormat: QueryResultOutputFormat | null;
  onSelectFormat: (format: QueryResultOutputFormat) => void;
}) {
  return (
    <div className="db-segmented-tabs">
      {formats.map((format) => {
        const selected = selectedFormat === format;
        return (
          <button
            key={format}
            type="button"
            className={`db-tab text-[11px] uppercase tracking-[0.16em] ${
              selected ? "db-tab-active" : ""
            }`}
            onClick={() => onSelectFormat(format)}
          >
            {format}
          </button>
        );
      })}
    </div>
  );
}

function CopyButtons({
  csvText,
  jsonText,
}: {
  csvText?: string;
  jsonText?: string;
}) {
  const [copied, setCopied] = useState<"csv" | "json" | null>(null);

  async function copyAs(format: "csv" | "json", text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(format);
    setTimeout(() => setCopied(null), 1500);
  }

  if (!csvText && !jsonText) {
    return null;
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      {csvText ? (
        <button
          type="button"
          className="db-button-secondary db-button-compact text-[11px] uppercase tracking-[0.14em]"
          onClick={() => void copyAs("csv", csvText)}
        >
          {copied === "csv" ? "Copied" : "Copy CSV"}
        </button>
      ) : null}
      {jsonText ? (
        <button
          type="button"
          className="db-button-secondary db-button-compact text-[11px] uppercase tracking-[0.14em]"
          onClick={() => void copyAs("json", jsonText)}
        >
          {copied === "json" ? "Copied" : "Copy JSON"}
        </button>
      ) : null}
    </div>
  );
}

function ResultMeta({
  executionTimeMs,
  summary,
}: {
  executionTimeMs: number;
  summary?: { rows?: number | null; details?: JsonValue | null } | null;
}) {
  return (
    <div className="db-text-muted flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.2em]">
      <span>{executionTimeMs} ms</span>
      {typeof summary?.rows === "number" ? <span>{summary.rows} rows</span> : null}
    </div>
  );
}
