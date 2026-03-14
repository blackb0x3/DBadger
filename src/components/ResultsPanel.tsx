import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState } from "react";

import type {
  JsonValue,
  QueryExecutionResult,
  QueryLogEntry,
  QueryResultSet,
  QueryResultSetData,
  SqlResultColumn,
} from "../types";
import { toCsv, toJsonExport } from "../lib/resultExport";
import { JsonTree } from "./JsonTree";

interface ResultsPanelProps {
  result?: QueryExecutionResult;
  error?: string;
  running: boolean;
  showColumnTypes: boolean;
  onCancel?: () => void;
}

export function ResultsPanel({ result, error, running, showColumnTypes, onCancel }: ResultsPanelProps) {
  const [activeViewId, setActiveViewId] = useState<string>();
  const [labelOverrides, setLabelOverrides] = useState<Record<string, string>>({});
  const [editingTabId, setEditingTabId] = useState<string | null>(null);

  useEffect(() => {
    if (!result) {
      setActiveViewId(undefined);
      setLabelOverrides({});
      setEditingTabId(null);
      return;
    }

    setActiveViewId(result.resultSets[0]?.id ?? (result.logs.length > 0 ? "logs" : undefined));
  }, [result]);

  if (running) {
    return (
      <section className="flex h-full items-center justify-center bg-[#09111a]">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-amber-300/30 border-t-amber-300" />
          <p className="text-sm text-slate-400">Executing query…</p>
          {onCancel ? (
            <button
              type="button"
              className="rounded-full border border-slate-700 px-4 py-1.5 text-xs uppercase tracking-[0.14em] text-slate-300 transition hover:border-rose-500/50 hover:text-rose-200"
              onClick={onCancel}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="h-full overflow-auto bg-[#09111a] p-5">
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
          {error}
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="flex h-full items-center justify-center bg-[#09111a]">
        <p className="max-w-sm text-center text-sm text-slate-500">
          Query results will appear here. SQL scripts can now return multiple result
          tabs plus a dedicated logs view, while MongoDB and Neo4j keep their
          structured JSON preview.
        </p>
      </section>
    );
  }

  const hasLogs = result.logs.length > 0;
  const shouldShowTabs = result.resultSets.length > 1 || hasLogs;
  const activeResultSet =
    result.resultSets.find((entry) => entry.id === activeViewId) ?? result.resultSets[0];
  const activeView = activeViewId === "logs" && hasLogs ? "logs" : "result";

  if (!shouldShowTabs && activeResultSet) {
    return renderResultSet(activeResultSet, result.executionTimeMs, true, showColumnTypes);
  }

  return (
    <section className="flex h-full flex-col bg-[#09111a]">
      <div className="border-b border-slate-900 bg-[#0b121d] px-4 py-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-auto">
            {result.resultSets.map((resultSet) => {
              const isActive = activeView === "result" && activeResultSet?.id === resultSet.id;
              const displayLabel = labelOverrides[resultSet.id] ?? resultSet.label;

              if (editingTabId === resultSet.id) {
                return (
                  <input
                    key={resultSet.id}
                    className="shrink-0 rounded-full border border-amber-300/40 bg-amber-400/10 px-3 py-1 text-sm text-amber-100 outline-none"
                    defaultValue={displayLabel}
                    autoFocus
                    onBlur={(event) => {
                      const value = event.currentTarget.value.trim();
                      if (value && value !== resultSet.label) {
                        setLabelOverrides((current) => ({ ...current, [resultSet.id]: value }));
                      } else if (value === resultSet.label) {
                        setLabelOverrides((current) => {
                          const next = { ...current };
                          delete next[resultSet.id];
                          return next;
                        });
                      }
                      setEditingTabId(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                      if (event.key === "Escape") {
                        setEditingTabId(null);
                      }
                    }}
                  />
                );
              }

              return (
                <button
                  key={resultSet.id}
                  type="button"
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition ${
                    isActive
                      ? "border-amber-300/40 bg-amber-400/10 text-amber-100"
                      : "border-slate-800 bg-slate-950/80 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                  onClick={() => setActiveViewId(resultSet.id)}
                  onDoubleClick={() => setEditingTabId(resultSet.id)}
                >
                  {displayLabel}
                </button>
              );
            })}
            {hasLogs ? (
              <button
                type="button"
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition ${
                  activeView === "logs"
                    ? "border-sky-300/35 bg-sky-400/10 text-sky-100"
                    : "border-slate-800 bg-slate-950/80 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
                onClick={() => setActiveViewId("logs")}
              >
                Logs
              </button>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {activeView === "result" && activeResultSet?.result.kind === "table" ? (
              <CopyButtons columns={activeResultSet.result.columns} rows={activeResultSet.result.rows} />
            ) : null}
            <ResultMeta executionTimeMs={result.executionTimeMs} />
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {activeView === "logs" ? (
          <LogsView logs={result.logs} executionTimeMs={result.executionTimeMs} />
        ) : activeResultSet ? (
          renderResultSet(activeResultSet, result.executionTimeMs, false, showColumnTypes)
        ) : (
          <section className="flex h-full items-center justify-center bg-[#09111a]">
            <p className="text-sm text-slate-500">No result sets were returned.</p>
          </section>
        )}
      </div>
    </section>
  );
}

function renderResultSet(
  resultSet: QueryResultSet,
  executionTimeMs: number,
  showMeta = true,
  showColumnTypes = true,
) {
  switch (resultSet.result.kind) {
    case "table":
      return (
        <TableResultView
          result={resultSet.result}
          executionTimeMs={executionTimeMs}
          showMeta={showMeta}
          showColumnTypes={showColumnTypes}
        />
      );
    case "message":
      return (
        <MessageResultView
          result={resultSet.result}
          executionTimeMs={executionTimeMs}
          showMeta={showMeta}
        />
      );
    case "documents":
      return (
        <DocumentResultView
          result={resultSet.result}
          executionTimeMs={executionTimeMs}
          showMeta={showMeta}
        />
      );
  }
}

const ROW_HEIGHT = 40;

function TableResultView({
  result,
  executionTimeMs,
  showMeta,
  showColumnTypes,
}: {
  result: Extract<QueryResultSetData, { kind: "table" }>;
  executionTimeMs: number;
  showMeta: boolean;
  showColumnTypes: boolean;
}) {
  const columns = useMemo<ColumnDef<Record<string, JsonValue>>[]>(
    () =>
      result.columns.map((column) => ({
        accessorKey: column.key,
        header: () => <TableColumnHeader column={column} showType={showColumnTypes} />,
        cell: ({ getValue }) => <CellValue value={getValue<JsonValue>()} />,
      })),
    [result.columns, showColumnTypes],
  );

  const table = useReactTable({
    data: result.rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const tableRows = table.getRowModel().rows;
  const scrollRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
  });

  return (
    <section className="flex h-full flex-col bg-[#09111a]">
      {showMeta ? (
        <div className="border-b border-slate-900 bg-[#0b121d] px-5 py-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <ResultMeta executionTimeMs={executionTimeMs} summary={{ rows: result.rowCount }} />
              {result.message ? <p className="mt-1 text-xs text-slate-400">{result.message}</p> : null}
            </div>
            <CopyButtons columns={result.columns} rows={result.rows} />
          </div>
        </div>
      ) : null}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">
        <table className="min-w-full border-collapse text-left text-sm font-mono">
          <thead className="sticky top-0 z-10 bg-[#0f1724]">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    className="border-b border-slate-800 px-4 py-3 font-medium text-slate-300"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {virtualizer.getVirtualItems().length > 0 && (
              <tr aria-hidden="true">
                <td style={{ height: `${virtualizer.getVirtualItems()[0]!.start}px`, padding: 0, border: 0 }} />
              </tr>
            )}
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const row = tableRows[virtualRow.index];
              if (!row) return null;
              return (
                <tr
                  key={row.id}
                  className="border-b border-slate-900/80 hover:bg-slate-900/40"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="align-top px-4 py-3 text-slate-100">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              );
            })}
            {virtualizer.getVirtualItems().length > 0 && (
              <tr aria-hidden="true">
                <td style={{ height: `${virtualizer.getTotalSize() - (virtualizer.getVirtualItems()[virtualizer.getVirtualItems().length - 1]?.end ?? 0)}px`, padding: 0, border: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MessageResultView({
  result,
  executionTimeMs,
  showMeta,
}: {
  result: Extract<QueryResultSetData, { kind: "message" }>;
  executionTimeMs: number;
  showMeta: boolean;
}) {
  return (
    <section className="h-full space-y-4 overflow-auto bg-[#09111a] p-5">
      {showMeta ? <ResultMeta executionTimeMs={executionTimeMs} summary={result.summary} /> : null}
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-50">
        {result.message}
      </div>
      {result.summary?.details ? <JsonTree value={result.summary.details} /> : null}
    </section>
  );
}

function DocumentResultView({
  result,
  executionTimeMs,
  showMeta,
}: {
  result: Extract<QueryResultSetData, { kind: "documents" }>;
  executionTimeMs: number;
  showMeta: boolean;
}) {
  const objectDocuments = result.documents.filter(isRecord);
  const columnKeys = Array.from(
    new Set(objectDocuments.flatMap((document) => Object.keys(document))),
  );
  const rows = objectDocuments as Record<string, JsonValue>[];

  const columnDefs = useMemo<ColumnDef<Record<string, JsonValue>>[]>(
    () =>
      columnKeys.map((column) => ({
        accessorKey: column,
        header: column,
        cell: ({ getValue }) => <CellValue value={getValue<JsonValue>()} />,
      })),
    [columnKeys],
  );

  const table = useReactTable({
    data: rows,
    columns: columnDefs,
    getCoreRowModel: getCoreRowModel(),
  });

  const hasTable = columnKeys.length > 0;

  return (
    <section className="flex h-full flex-col bg-[#09111a]">
      {showMeta ? (
        <div className="border-b border-slate-900 bg-[#0b121d] px-5 py-3">
          <ResultMeta
            executionTimeMs={executionTimeMs}
            summary={result.summary ?? { rows: result.rowCount }}
          />
        </div>
      ) : null}
      <div className="grid min-h-0 flex-1 gap-px bg-slate-900 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="min-h-0 overflow-auto bg-slate-950 p-4">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Structured Preview
          </h3>
          {hasTable ? (
            <table className="min-w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 bg-slate-950">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        className="border-b border-slate-800 px-3 py-2 font-medium text-slate-300"
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className="border-b border-slate-900/80">
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="align-top px-3 py-2 text-slate-100">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-slate-500">
              The result is not a flat object list, so only the JSON view is available.
            </p>
          )}
        </div>
        <div className="min-h-0 overflow-auto bg-[#0b111d] p-4">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            JSON View
          </h3>
          <div className="space-y-3">
            {result.documents.map((document, index) => (
              <div key={index} className="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
                <JsonTree value={document} label={`result_${index}`} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function LogsView({
  logs,
  executionTimeMs,
}: {
  logs: QueryLogEntry[];
  executionTimeMs: number;
}) {
  return (
    <section className="h-full overflow-auto bg-[#09111a] p-5">
      <ResultMeta executionTimeMs={executionTimeMs} />
      <div className="mt-4 space-y-3">
        {logs.map((entry) => (
          <div
            key={entry.id}
            className={`rounded-2xl border p-4 ${
              entry.tone === "success"
                ? "border-emerald-500/25 bg-emerald-500/8"
                : entry.tone === "error"
                  ? "border-rose-500/25 bg-rose-500/8"
                  : "border-slate-800 bg-slate-950/80"
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              {entry.statementIndex ? (
                <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-400">
                  Statement {entry.statementIndex}
                </span>
              ) : null}
              <span className="text-sm font-medium text-slate-100">{entry.title}</span>
            </div>
            {entry.message ? (
              <pre className="mt-3 overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-slate-800 bg-[#0b111d] p-3 text-xs text-slate-300">
                {entry.message}
              </pre>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function ResultMeta({
  executionTimeMs,
  summary,
}: {
  executionTimeMs: number;
  summary?: { rows?: number; details?: JsonValue };
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.2em] text-slate-500">
      <span>{executionTimeMs} ms</span>
      {typeof summary?.rows === "number" ? <span>{summary.rows} rows</span> : null}
    </div>
  );
}

function CellValue({ value }: { value: JsonValue }) {
  if (value === null) {
    return <span className="text-slate-500">null</span>;
  }

  if (typeof value === "object") {
    return (
      <pre className="max-w-[32rem] whitespace-pre-wrap break-words text-xs text-cyan-200">
        {JSON.stringify(value, null, 2)}
      </pre>
    );
  }

  return <span>{String(value)}</span>;
}

function TableColumnHeader({ column, showType }: { column: SqlResultColumn; showType: boolean }) {
  const nullableLabel =
    column.nullable === true ? "nullable" : column.nullable === false ? "not null" : undefined;

  return (
    <div>
      <div className="font-medium text-slate-200">{column.name}</div>
      {showType ? (
        <div className="mt-1 text-[10px] uppercase tracking-[0.16em] text-slate-500">
          {column.dataType}
          {nullableLabel ? ` • ${nullableLabel}` : ""}
        </div>
      ) : null}
    </div>
  );
}

function CopyButtons({
  columns,
  rows,
}: {
  columns: SqlResultColumn[];
  rows: Record<string, JsonValue>[];
}) {
  const [copied, setCopied] = useState<"csv" | "json" | null>(null);

  async function copyAs(format: "csv" | "json") {
    const text =
      format === "csv"
        ? toCsv(columns, rows)
        : toJsonExport(columns, rows);
    await navigator.clipboard.writeText(text);
    setCopied(format);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        className="rounded-full border border-slate-700 px-3 py-1 text-[11px] uppercase tracking-[0.14em] text-slate-300 transition hover:border-slate-500 hover:text-white"
        onClick={() => void copyAs("csv")}
      >
        {copied === "csv" ? "Copied" : "Copy CSV"}
      </button>
      <button
        type="button"
        className="rounded-full border border-slate-700 px-3 py-1 text-[11px] uppercase tracking-[0.14em] text-slate-300 transition hover:border-slate-500 hover:text-white"
        onClick={() => void copyAs("json")}
      >
        {copied === "json" ? "Copied" : "Copy JSON"}
      </button>
    </div>
  );
}

function isRecord(value: JsonValue): value is Record<string, JsonValue> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
