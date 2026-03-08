import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";

import type { JsonValue, QueryExecutionResult, SqlResultColumn } from "../types";
import { JsonTree } from "./JsonTree";

interface ResultsPanelProps {
  result?: QueryExecutionResult;
  error?: string;
  running: boolean;
}

export function ResultsPanel({ result, error, running }: ResultsPanelProps) {
  if (running) {
    return (
      <section className="flex h-full items-center justify-center bg-slate-950/60">
        <div className="space-y-2 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-amber-300/30 border-t-amber-300" />
          <p className="text-sm text-slate-400">Executing query…</p>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="h-full overflow-auto bg-slate-950/60 p-5">
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
          {error}
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="flex h-full items-center justify-center bg-slate-950/60">
        <p className="max-w-sm text-center text-sm text-slate-500">
          Query results will appear here. SQL renders as a grid, while MongoDB and Neo4j results
          keep a raw JSON view beside the structured preview.
        </p>
      </section>
    );
  }

  if (result.kind === "table") {
    return <TableResultView result={result} />;
  }

  if (result.kind === "message") {
    return (
      <section className="h-full space-y-4 overflow-auto bg-slate-950/60 p-5">
        <ResultMeta executionTimeMs={result.executionTimeMs} summary={result.summary} />
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-50">
          {result.message}
        </div>
        {result.summary?.details ? <JsonTree value={result.summary.details} /> : null}
      </section>
    );
  }

  return <DocumentResultView result={result} />;
}

function TableResultView({
  result,
}: {
  result: Extract<QueryExecutionResult, { kind: "table" }>;
}) {
  const columns: ColumnDef<Record<string, JsonValue>>[] = result.columns.map((column) => ({
    accessorKey: column.key,
    header: () => <TableColumnHeader column={column} />,
    cell: ({ getValue }) => <CellValue value={getValue<JsonValue>()} />,
  }));

  const table = useReactTable({
    data: result.rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <section className="flex h-full flex-col bg-slate-950/60">
      <div className="border-b border-slate-900 bg-slate-950/90 px-5 py-3">
        <ResultMeta executionTimeMs={result.executionTimeMs} summary={{ rows: result.rowCount }} />
        {result.message ? <p className="mt-1 text-xs text-slate-400">{result.message}</p> : null}
      </div>
      <div className="min-h-0 overflow-auto">
        <table className="min-w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 z-10 bg-slate-900/95">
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
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="border-b border-slate-900/80 hover:bg-slate-900/40">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="align-top px-4 py-3 text-slate-100">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DocumentResultView({
  result,
}: {
  result: Extract<QueryExecutionResult, { kind: "documents" }>;
}) {
  const objectDocuments = result.documents.filter(isRecord);
  const columns = Array.from(
    new Set(objectDocuments.flatMap((document) => Object.keys(document))),
  );
  const rows = objectDocuments as Record<string, JsonValue>[];

  const table =
    columns.length > 0
      ? useReactTable({
          data: rows,
          columns: columns.map<ColumnDef<Record<string, JsonValue>>>((column) => ({
            accessorKey: column,
            header: column,
            cell: ({ getValue }) => <CellValue value={getValue<JsonValue>()} />,
          })),
          getCoreRowModel: getCoreRowModel(),
        })
      : null;

  return (
    <section className="flex h-full flex-col bg-slate-950/60">
      <div className="border-b border-slate-900 bg-slate-950/90 px-5 py-3">
        <ResultMeta
          executionTimeMs={result.executionTimeMs}
          summary={result.summary ?? { rows: result.rowCount }}
        />
      </div>
      <div className="grid min-h-0 flex-1 gap-px bg-slate-900 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="min-h-0 overflow-auto bg-slate-950 p-4">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Structured Preview
          </h3>
          {table ? (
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
            <p className="text-sm text-slate-500">The result is not a flat object list, so only the JSON view is available.</p>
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

function TableColumnHeader({ column }: { column: SqlResultColumn }) {
  const nullableLabel =
    column.nullable === true ? "nullable" : column.nullable === false ? "not null" : undefined;

  return (
    <div>
      <div className="font-medium text-slate-200">{column.name}</div>
      <div className="mt-1 text-[10px] uppercase tracking-[0.16em] text-slate-500">
        {column.dataType}
        {nullableLabel ? ` • ${nullableLabel}` : ""}
      </div>
    </div>
  );
}

function isRecord(value: JsonValue): value is Record<string, JsonValue> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
