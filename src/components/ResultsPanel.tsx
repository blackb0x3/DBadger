import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import {
  getFilteredRowModel,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type Column as TableColumn,
  type ColumnFiltersState,
  type ColumnDef,
  type FilterFn,
  type SortingFn,
  type SortingState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from "react";

import type {
  AppSettings,
  DatabaseKind,
  EditorColorScheme,
  GraphResultData,
  JsonValue,
  QueryExecutionResult,
  QueryLogEntry,
  QueryResultOutputFormat,
  QueryResultSet,
  QueryResultSetData,
  SqlResultColumn,
} from "../types";
import { getMonacoThemeName } from "../lib/appearance";
import { createResultsCommandBridge } from "../lib/commands/resultsBridge";
import type { ResultsCommandBridge } from "../lib/commands/types";
import {
  getAvailableResultOutputFormats,
  getDefaultResultOutputFormat,
  getResultTableModel,
  resolveResultOutputFormat,
  toTableJsonValue,
} from "../lib/resultFormats";
import { configureMonaco } from "../lib/monaco";
import { getResultExportPayload } from "../lib/resultExport";
import { JsonTree } from "./JsonTree";

interface ResultsPanelProps {
  result?: QueryExecutionResult;
  databaseKind?: DatabaseKind;
  error?: string;
  running: boolean;
  showColumnTypes: boolean;
  showRowNumbers: boolean;
  settings: AppSettings;
  onRememberDefaultOutputFormat?: (
    databaseKind: DatabaseKind,
    format: QueryResultOutputFormat,
  ) => void;
  onCancel?: () => void;
  onResultsBridgeChange?: (bridge: ResultsCommandBridge | null) => void;
}

const ROW_HEIGHT = 40;
const GRAPH_VIEWPORT = {
  width: 920,
  height: 560,
};

interface SelectedTableCell {
  rowIndex: number;
  columnKey: string;
  clipboardText: string;
}

const SelectedCellContext = createContext<SelectedTableCell | null>(null);

type TableRowData = Record<string, JsonValue>;

const localTableFilterFn: FilterFn<TableRowData> = (row, columnId, filterValue) => {
  const normalizedFilter = String(filterValue ?? "").trim().toLowerCase();
  if (!normalizedFilter) {
    return true;
  }

  return serializeCellValueForClipboard(row.getValue<JsonValue>(columnId))
    .toLowerCase()
    .includes(normalizedFilter);
};

const localTableSortingFn: SortingFn<TableRowData> = (rowA, rowB, columnId) =>
  compareTableValues(
    rowA.getValue<JsonValue>(columnId),
    rowB.getValue<JsonValue>(columnId),
  );

export function ResultsPanel({
  result,
  databaseKind,
  error,
  running,
  showColumnTypes,
  showRowNumbers,
  settings,
  onRememberDefaultOutputFormat,
  onCancel,
  onResultsBridgeChange,
}: ResultsPanelProps) {
  const [activeViewId, setActiveViewId] = useState<string>();
  const [labelOverrides, setLabelOverrides] = useState<Record<string, string>>({});
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [selectedFormats, setSelectedFormats] = useState<Record<string, QueryResultOutputFormat>>({});

  useEffect(() => {
    if (!result) {
      setActiveViewId(undefined);
      setLabelOverrides({});
      setEditingTabId(null);
      setSelectedFormats({});
      return;
    }

    if (settings.results.initialActivePane === "logs" && result.logs.length > 0) {
      setActiveViewId("logs");
      setSelectedFormats({});
      return;
    }

    setActiveViewId(result.resultSets[0]?.id ?? (result.logs.length > 0 ? "logs" : undefined));
    setSelectedFormats({});
  }, [result, settings.results.initialActivePane]);

  const hasLogs = result ? result.logs.length > 0 : false;
  const activeResultSet =
    result?.resultSets.find((entry) => entry.id === activeViewId) ?? result?.resultSets[0];
  const activeView = activeViewId === "logs" && hasLogs ? "logs" : "result";

  useEffect(() => {
    if (!onResultsBridgeChange) {
      return;
    }

    if (!result || running || error || activeView !== "result" || !activeResultSet) {
      onResultsBridgeChange(null);
      return;
    }

    onResultsBridgeChange(
      createResultsCommandBridge({
        getActiveResultSet: () => activeResultSet,
      }),
    );
  }, [
    activeResultSet,
    activeView,
    error,
    onResultsBridgeChange,
    result,
    running,
  ]);

  if (running) {
    return (
      <section className="db-frame flex h-full items-center justify-center">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-[color:var(--db-accent-soft-bg)] border-t-[color:var(--db-accent)]" />
          <p className="db-text-secondary text-sm">Executing query…</p>
          {onCancel ? (
            <button
              type="button"
              className="db-pill-danger rounded-full px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition"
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
      <section className="db-frame h-full overflow-auto p-5">
        <div className="db-alert-danger rounded-2xl p-4 text-sm">
          {error}
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="db-frame flex h-full items-center justify-center">
        <p className="db-text-muted max-w-sm text-center text-sm">
          Query results will appear here. SQL results open in a table, document databases
          open in JSON, and graph queries can switch into a node-and-edge view.
        </p>
      </section>
    );
  }

  const shouldShowTabs = result.resultSets.length > 1 || hasLogs;
  const availableFormats =
    activeView === "result" && activeResultSet
      ? getAvailableResultOutputFormats(activeResultSet)
      : [];
  const preferredFormat =
    activeResultSet && databaseKind
      ? selectedFormats[activeResultSet.id] ??
        getDefaultResultOutputFormat(settings, databaseKind)
      : activeResultSet
        ? selectedFormats[activeResultSet.id] ??
          (getAvailableResultOutputFormats(activeResultSet)[0] ?? "json")
        : undefined;
  const effectiveFormat =
    activeView === "result" && activeResultSet && preferredFormat
      ? resolveResultOutputFormat({
          preferredFormat,
          resultSet: activeResultSet,
        })
      : null;
  const exportPayload =
    activeView === "result" && activeResultSet
      ? getResultExportPayload(activeResultSet)
      : null;
  const summary =
    activeView === "result" && activeResultSet
      ? getResultSummary(activeResultSet.result)
      : undefined;

  return (
    <section className="db-frame flex h-full flex-col">
      <div className="db-panel-soft border-b px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-auto">
            {shouldShowTabs ? (
              <>
                {result.resultSets.map((resultSet) => {
                  const isActive = activeView === "result" && activeResultSet?.id === resultSet.id;
                  const displayLabel = labelOverrides[resultSet.id] ?? resultSet.label;

                  if (editingTabId === resultSet.id) {
                    return (
                      <input
                        key={resultSet.id}
                        className="db-choice-card-selected db-text-accent shrink-0 rounded-full px-3 py-1 text-sm outline-none"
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
                          ? "db-choice-card-selected db-text-accent"
                          : "db-choice-card db-text-secondary hover:text-[var(--db-text-primary)]"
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
                        ? "db-choice-card-selected db-text-accent"
                        : "db-choice-card db-text-secondary hover:text-[var(--db-text-primary)]"
                    }`}
                    onClick={() => setActiveViewId("logs")}
                  >
                    Logs
                  </button>
                ) : null}
              </>
            ) : (
              <div>
                <p className="db-text-muted text-xs font-semibold uppercase tracking-[0.22em]">
                  {activeView === "logs" ? "Execution logs" : activeResultSet?.label ?? "Results"}
                </p>
                {activeView === "result" && activeResultSet?.result.kind === "table" && activeResultSet.result.message ? (
                  <p className="db-text-secondary mt-1 text-xs">{activeResultSet.result.message}</p>
                ) : null}
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
            {activeView === "result" && activeResultSet && availableFormats.length > 1 ? (
              <FormatToggle
                formats={availableFormats}
                selectedFormat={effectiveFormat}
                onSelectFormat={(format) =>
                  {
                    setSelectedFormats((current) => ({
                      ...current,
                      [activeResultSet.id]: format,
                    }));

                    if (
                      settings.results.rememberLastOutputFormat &&
                      databaseKind &&
                      onRememberDefaultOutputFormat
                    ) {
                      onRememberDefaultOutputFormat(databaseKind, format);
                    }
                  }
                }
              />
            ) : null}
            {exportPayload ? (
              <CopyButtons csvText={exportPayload.csvText} jsonText={exportPayload.jsonText} />
            ) : null}
            <ResultMeta executionTimeMs={result.executionTimeMs} summary={summary} />
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {activeView === "logs" ? (
          <LogsView logs={result.logs} />
        ) : activeResultSet ? (
          <ResultSetBody
            resultSet={activeResultSet}
            format={effectiveFormat}
            showColumnTypes={showColumnTypes}
            showRowNumbers={showRowNumbers}
            editorColorScheme={settings.appearance.editorColorScheme}
          />
        ) : (
          <section className="db-frame flex h-full items-center justify-center">
            <p className="db-text-muted text-sm">No result sets were returned.</p>
          </section>
        )}
      </div>
    </section>
  );
}

function ResultSetBody({
  resultSet,
  format,
  showColumnTypes,
  showRowNumbers,
  editorColorScheme,
}: {
  resultSet: QueryResultSet;
  format: QueryResultOutputFormat | null;
  showColumnTypes: boolean;
  showRowNumbers: boolean;
  editorColorScheme: EditorColorScheme;
}) {
  switch (resultSet.result.kind) {
    case "message":
      return <MessageResultView result={resultSet.result} />;
    case "table":
      if (format === "json") {
        return (
          <JsonResultView
            value={toTableJsonValue(resultSet.result.columns, resultSet.result.rows)}
            editorColorScheme={editorColorScheme}
          />
        );
      }

      return (
        <TableResultView
          columns={resultSet.result.columns}
          rows={resultSet.result.rows}
          showColumnTypes={showColumnTypes}
          showRowNumbers={showRowNumbers}
        />
      );
    case "documents":
      if (format === "graph") {
        return <GraphResultView graph={resultSet.result.graph ?? undefined} />;
      }
      if (format === "table") {
        const tableModel = getResultTableModel(resultSet);
        if (tableModel) {
          return (
            <TableResultView
              columns={tableModel.columns}
              rows={tableModel.rows}
              showColumnTypes={false}
              showRowNumbers={showRowNumbers}
            />
          );
        }
      }

      return (
        <JsonResultView
          value={resultSet.result.documents}
          editorColorScheme={editorColorScheme}
        />
      );
  }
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
    <div className="db-panel-muted flex items-center gap-1 rounded-full border p-1">
      {formats.map((format) => {
        const selected = selectedFormat === format;
        return (
          <button
            key={format}
            type="button"
            className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.16em] transition ${
              selected
                ? "bg-[color:var(--db-accent-soft-bg)] text-[var(--db-accent-text)]"
                : "db-text-secondary hover:text-[var(--db-text-primary)]"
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

function TableResultView({
  columns: resultColumns,
  rows,
  showColumnTypes,
  showRowNumbers,
}: {
  columns: SqlResultColumn[];
  rows: Record<string, JsonValue>[];
  showColumnTypes: boolean;
  showRowNumbers: boolean;
}) {
  const [selectedCell, setSelectedCell] = useState<SelectedTableCell | null>(null);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [openFilterColumnKey, setOpenFilterColumnKey] = useState<string | null>(null);
  const columns = useMemo<ColumnDef<TableRowData>[]>(
    () =>
      resultColumns.map((column) => ({
        accessorKey: column.key,
        header: ({ column: tableColumn }) => (
          <TableColumnHeader
            column={column}
            tableColumn={tableColumn}
            showType={showColumnTypes}
            filterOpen={openFilterColumnKey === column.key}
            onToggleFilter={() =>
              setOpenFilterColumnKey((current) =>
                current === column.key ? null : column.key,
              )
            }
          />
        ),
        filterFn: localTableFilterFn,
        sortingFn: localTableSortingFn,
        cell: ({ getValue, row }) => (
          <CellValue
            value={getValue<JsonValue>()}
            rowIndex={row.index}
            columnKey={column.key}
          />
        ),
      })),
    [openFilterColumnKey, resultColumns, showColumnTypes],
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: {
      sorting,
      columnFilters,
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const tableRows = table.getRowModel().rows;
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
  });

  useEffect(() => {
    setSelectedCell(null);
    setSorting([]);
    setColumnFilters([]);
    setOpenFilterColumnKey(null);
  }, [resultColumns, rows]);

  useEffect(() => {
    setSelectedCell(null);
  }, [columnFilters, sorting]);

  async function copySelectedCell() {
    if (!selectedCell || !navigator.clipboard?.writeText) {
      return;
    }

    await navigator.clipboard.writeText(selectedCell.clipboardText);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT")
    ) {
      return;
    }

    if (
      !selectedCell ||
      !(event.ctrlKey || event.metaKey) ||
      event.altKey ||
      event.key.toLowerCase() !== "c"
    ) {
      return;
    }

    event.preventDefault();
    void copySelectedCell();
  }

  function handleSelectCell(
    rowIndex: number,
    columnKey: string,
    value: JsonValue,
    event: ReactMouseEvent<HTMLTableCellElement>,
  ) {
    setSelectedCell({
      rowIndex,
      columnKey,
      clipboardText: serializeCellValueForClipboard(value),
    });

    const tableContainer = event.currentTarget.closest("[aria-label='Result table']");
    if (tableContainer instanceof HTMLElement) {
      tableContainer.focus();
    }
  }

  return (
    <SelectedCellContext.Provider value={selectedCell}>
      <div
        ref={scrollRef}
        className="db-table-shell h-full overflow-auto outline-none"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        aria-label="Result table"
      >
      <table className="min-w-full border-collapse text-left text-sm font-mono">
        <thead className="db-table-head sticky top-0 z-10">
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {showRowNumbers ? (
                <th className="db-table-head db-text-muted w-16 border-b border-r px-3 py-3 text-right text-xs font-semibold uppercase tracking-[0.16em]">
                  #
                </th>
              ) : null}
              {headerGroup.headers.map((header) => (
                <th
                  key={header.id}
                  className="db-table-head relative border-b border-r px-4 py-3 font-medium last:border-r-0"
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
          {tableRows.length === 0 ? (
            <tr>
              <td
                colSpan={resultColumns.length + (showRowNumbers ? 1 : 0)}
                className="db-text-muted px-4 py-8 text-center text-sm"
              >
                No rows match the current filters.
              </td>
            </tr>
          ) : null}
          {virtualizer.getVirtualItems().length > 0 ? (
            <tr aria-hidden="true">
              <td
                style={{
                  height: `${virtualizer.getVirtualItems()[0]!.start}px`,
                  padding: 0,
                  border: 0,
                }}
              />
            </tr>
          ) : null}
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const row = tableRows[virtualRow.index];
            if (!row) {
              return null;
            }

            return (
              <tr
                key={row.id}
                className={`db-table-row border-b ${
                  virtualRow.index % 2 === 0 ? "db-table-row-even" : "db-table-row-odd"
                }`}
              >
                {showRowNumbers ? (
                  <td className="db-table-cell db-text-muted border-r px-3 py-3 text-right align-top text-xs">
                    {virtualRow.index + 1}
                  </td>
                ) : null}
                {row.getVisibleCells().map((cell) => {
                  const isSelected =
                    selectedCell?.rowIndex === row.index &&
                    selectedCell?.columnKey === cell.column.id;
                  const cellValue = cell.getValue<JsonValue>();

                  return (
                    <td
                      key={cell.id}
                      className={`db-table-cell cursor-pointer border-r p-0 align-top last:border-r-0 ${
                        isSelected ? "db-selection" : ""
                      }`}
                      onClick={(event) =>
                        handleSelectCell(row.index, cell.column.id, cellValue, event)
                      }
                      data-row-index={row.index}
                      data-column-key={cell.column.id}
                      data-selected={isSelected ? "true" : "false"}
                      aria-selected={isSelected}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {virtualizer.getVirtualItems().length > 0 ? (
            <tr aria-hidden="true">
              <td
                style={{
                  height: `${virtualizer.getTotalSize() - (virtualizer.getVirtualItems()[virtualizer.getVirtualItems().length - 1]?.end ?? 0)}px`,
                  padding: 0,
                  border: 0,
                }}
              />
            </tr>
          ) : null}
        </tbody>
      </table>
      </div>
    </SelectedCellContext.Provider>
  );
}

function MessageResultView({
  result,
}: {
  result: Extract<QueryResultSetData, { kind: "message" }>;
}) {
  return (
    <section className="db-table-shell h-full space-y-4 overflow-auto p-5">
      <div className="db-success-card rounded-2xl p-4 text-sm">
        {result.message}
      </div>
      {result.summary?.details ? <JsonTree value={result.summary.details} /> : null}
    </section>
  );
}

function JsonResultView({
  value,
  editorColorScheme,
}: {
  value: JsonValue;
  editorColorScheme: EditorColorScheme;
}) {
  const [jsonViewMode, setJsonViewMode] = useState<"preview" | "raw">("preview");
  const rawJson = useMemo(() => JSON.stringify(value, null, 2), [value]);

  const handleBeforeMount: BeforeMount = (monaco) => {
    configureMonaco(monaco);
  };

  const handleMount: OnMount = (editor) => {
    void editor.getAction("editor.action.formatDocument")?.run();
  };

  return (
    <section className="db-frame h-full overflow-auto p-4">
      <div className="db-panel-soft flex h-full min-h-0 flex-col rounded-[24px] border p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="db-text-muted text-xs font-semibold uppercase tracking-[0.22em]">
            JSON view
          </h3>
          <div className="db-panel-muted flex items-center gap-1 rounded-full border p-1">
            <button
              type="button"
              className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.16em] transition ${
                jsonViewMode === "preview"
                  ? "bg-[color:var(--db-accent-soft-bg)] text-[var(--db-accent-text)]"
                  : "db-text-secondary hover:text-[var(--db-text-primary)]"
              }`}
              onClick={() => setJsonViewMode("preview")}
            >
              Preview
            </button>
            <button
              type="button"
              className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.16em] transition ${
                jsonViewMode === "raw"
                  ? "bg-[color:var(--db-accent-soft-bg)] text-[var(--db-accent-text)]"
                  : "db-text-secondary hover:text-[var(--db-text-primary)]"
              }`}
              onClick={() => setJsonViewMode("raw")}
            >
              Raw
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {jsonViewMode === "preview" ? (
            <JsonTree value={value} label="results" />
          ) : (
            <Editor
              height="100%"
              beforeMount={handleBeforeMount}
              theme={getMonacoThemeName(editorColorScheme)}
              defaultLanguage="json"
              value={rawJson}
              onMount={handleMount}
              options={{
                readOnly: true,
                wordWrap: "on",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                overviewRulerBorder: false,
                folding: true,
                lineNumbers: "on",
                glyphMargin: false,
                renderLineHighlight: "none",
                automaticLayout: true,
              }}
            />
          )}
        </div>
      </div>
    </section>
  );
}

function GraphResultView({ graph }: { graph?: GraphResultData }) {
  const [selectedNodeId, setSelectedNodeId] = useState<string>();
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>();
  const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 1 });
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    setSelectedNodeId(graph?.nodes[0]?.id);
    setSelectedEdgeId(undefined);
    setViewport({ x: 0, y: 0, scale: 1 });
  }, [graph]);

  const layout = useMemo(() => {
    const nodes = graph?.nodes ?? [];
    return new Map(
      nodes.map((node, index) => {
        if (nodes.length === 1) {
          return [node.id, { x: 0, y: 0 }] as const;
        }

        const angle = (index / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
        const radius = Math.min(GRAPH_VIEWPORT.width, GRAPH_VIEWPORT.height) * 0.3;

        return [
          node.id,
          {
            x: Math.cos(angle) * radius,
            y: Math.sin(angle) * radius,
          },
        ] as const;
      }),
    );
  }, [graph]);

  const selectedNode = graph?.nodes.find((node) => node.id === selectedNodeId);
  const selectedEdge = graph?.edges.find((edge) => edge.id === selectedEdgeId);

  if (!graph || graph.nodes.length === 0) {
    return (
      <section className="db-table-shell flex h-full items-center justify-center">
        <p className="db-text-muted max-w-md text-center text-sm">
          No graph entities were found in this result set, so the graph view is unavailable.
        </p>
      </section>
    );
  }

  function handleWheel(event: ReactWheelEvent<SVGSVGElement>) {
    event.preventDefault();
    const nextScale = Math.min(2.5, Math.max(0.45, viewport.scale - event.deltaY * 0.0012));
    setViewport((current) => ({ ...current, scale: nextScale }));
  }

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.target !== event.currentTarget) {
      return;
    }

    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: viewport.x,
      originY: viewport.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedNodeId(undefined);
    setSelectedEdgeId(undefined);
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!dragStateRef.current || dragStateRef.current.pointerId !== event.pointerId) {
      return;
    }

    const deltaX = event.clientX - dragStateRef.current.startX;
    const deltaY = event.clientY - dragStateRef.current.startY;
    const { originX, originY } = dragStateRef.current;
    setViewport((current) => ({
      ...current,
      x: originX + deltaX,
      y: originY + deltaY,
    }));
  }

  function handlePointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (dragStateRef.current?.pointerId === event.pointerId) {
      dragStateRef.current = null;
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <section className="db-table-shell grid h-full min-h-0 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-h-0 overflow-hidden border-b border-[color:var(--db-border-strong)] xl:border-b-0 xl:border-r">
        <div className="db-panel-soft flex items-center justify-between border-b px-4 py-3">
          <div>
            <p className="db-text-muted text-xs font-semibold uppercase tracking-[0.22em]">
              Graph view
            </p>
            <p className="db-text-secondary mt-1 text-xs">
              Drag to pan, scroll to zoom, click a node or relationship for details.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="db-pill rounded-full px-3 py-1 text-xs transition"
              onClick={() =>
                setViewport((current) => ({
                  ...current,
                  scale: Math.max(0.45, current.scale - 0.15),
                }))
              }
            >
              -
            </button>
            <button
              type="button"
              className="db-pill rounded-full px-3 py-1 text-xs transition"
              onClick={() => setViewport({ x: 0, y: 0, scale: 1 })}
            >
              Reset
            </button>
            <button
              type="button"
              className="db-pill rounded-full px-3 py-1 text-xs transition"
              onClick={() =>
                setViewport((current) => ({
                  ...current,
                  scale: Math.min(2.5, current.scale + 0.15),
                }))
              }
            >
              +
            </button>
          </div>
        </div>
        <svg
          className="db-graph-canvas h-full w-full touch-none"
          viewBox={`${-GRAPH_VIEWPORT.width / 2} ${-GRAPH_VIEWPORT.height / 2} ${GRAPH_VIEWPORT.width} ${GRAPH_VIEWPORT.height}`}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
            {graph.edges.map((edge) => {
              const start = layout.get(edge.startNodeId);
              const end = layout.get(edge.endNodeId);

              if (!start || !end) {
                return null;
              }

              const isSelected = selectedEdgeId === edge.id;
              const midX = (start.x + end.x) / 2;
              const midY = (start.y + end.y) / 2;

              return (
                <g
                  key={edge.id}
                  className="cursor-pointer"
                  onClick={() => {
                    setSelectedEdgeId(edge.id);
                    setSelectedNodeId(undefined);
                  }}
                >
                  <line
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    stroke={isSelected ? "var(--db-accent)" : "var(--db-info)"}
                    strokeOpacity={isSelected ? 0.95 : 0.55}
                    strokeWidth={isSelected ? 4 : 2.5}
                  />
                  <text
                    x={midX}
                    y={midY - 10}
                    textAnchor="middle"
                    className="select-none text-[11px] uppercase tracking-[0.14em]"
                    fill="var(--db-text-secondary)"
                  >
                    {edge.type}
                  </text>
                </g>
              );
            })}

            {graph.nodes.map((node) => {
              const point = layout.get(node.id);
              if (!point) {
                return null;
              }

              const isSelected = selectedNodeId === node.id;
              const label = node.labels[0] ?? "Node";

              return (
                <g
                  key={node.id}
                  className="cursor-pointer"
                  transform={`translate(${point.x} ${point.y})`}
                  onClick={() => {
                    setSelectedNodeId(node.id);
                    setSelectedEdgeId(undefined);
                  }}
                >
                  <circle
                    r={isSelected ? 34 : 28}
                    fill={
                      isSelected
                        ? "color-mix(in srgb, var(--db-accent) 82%, black 8%)"
                        : "var(--db-panel-soft-bg)"
                    }
                    fillOpacity={isSelected ? 0.9 : 0.95}
                    stroke={
                      isSelected
                        ? "color-mix(in srgb, var(--db-accent) 54%, white 38%)"
                        : "var(--db-info)"
                    }
                    strokeWidth={isSelected ? 4 : 2.5}
                  />
                  <text
                    y={-4}
                    textAnchor="middle"
                    className="pointer-events-none select-none text-[12px] font-semibold"
                    fill="var(--db-text-primary)"
                  >
                    {label}
                  </text>
                  <text
                    y={14}
                    textAnchor="middle"
                    className="pointer-events-none select-none text-[10px]"
                    fill="var(--db-text-muted)"
                  >
                    {truncateNodeId(node.id)}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <aside className="db-panel-soft min-h-0 overflow-auto p-4">
        <h3 className="db-text-muted text-xs font-semibold uppercase tracking-[0.22em]">
          Inspector
        </h3>
        {selectedNode ? (
          <GraphInspectorCard title={selectedNode.labels.join(" · ") || "Node"} subtitle={`Node ${selectedNode.id}`}>
            <JsonTree value={selectedNode.properties} label="properties" />
          </GraphInspectorCard>
        ) : selectedEdge ? (
          <GraphInspectorCard title={selectedEdge.type} subtitle={`Relationship ${selectedEdge.id}`}>
            <div className="db-panel-muted db-text-secondary mb-3 rounded-2xl border p-3 text-xs">
              <div>{selectedEdge.startNodeId} → {selectedEdge.endNodeId}</div>
            </div>
            <JsonTree value={selectedEdge.properties} label="properties" />
          </GraphInspectorCard>
        ) : (
          <div className="db-panel-muted db-text-muted mt-4 rounded-2xl border border-dashed p-4 text-sm">
            Select a node or relationship to inspect its properties.
          </div>
        )}
      </aside>
    </section>
  );
}

function GraphInspectorCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="db-panel-muted mt-4 rounded-[24px] border p-4">
      <p className="db-kicker text-[10px] font-semibold uppercase tracking-[0.18em]">
        {subtitle}
      </p>
      <h4 className="db-text-primary mt-2 text-lg font-medium">{title}</h4>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function LogsView({ logs }: { logs: QueryLogEntry[] }) {
  return (
    <section className="db-table-shell h-full overflow-auto p-5">
      <div className="space-y-3">
        {logs.map((entry) => (
          <div
            key={entry.id}
            className={`rounded-2xl border p-4 ${
              entry.tone === "success"
                ? "db-log-card-success"
                : entry.tone === "error"
                  ? "db-log-card-error"
                  : "db-log-card-neutral"
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              {entry.statementIndex ? (
                <span className="db-badge rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.16em]">
                  Statement {entry.statementIndex}
                </span>
              ) : null}
              <span className="db-text-primary text-sm font-medium">{entry.title}</span>
            </div>
            {entry.message ? (
              <pre className="db-code-block mt-3 overflow-auto whitespace-pre-wrap break-words rounded-2xl p-3 text-xs">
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
  summary?: { rows?: number | null; details?: JsonValue | null } | null;
}) {
  return (
    <div className="db-text-muted flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.2em]">
      <span>{executionTimeMs} ms</span>
      {typeof summary?.rows === "number" ? <span>{summary.rows} rows</span> : null}
    </div>
  );
}

function CellValue({
  value,
  rowIndex,
  columnKey,
}: {
  value: JsonValue;
  rowIndex: number;
  columnKey: string;
}) {
  const selectedCell = useContext(SelectedCellContext);
  const isSelected =
    selectedCell?.rowIndex === rowIndex &&
    selectedCell?.columnKey === columnKey;
  const clipboardText = serializeCellValueForClipboard(value);

  if (value === null) {
    return (
      <div
        className={`block min-h-10 w-full px-4 py-3 text-left transition outline-none ${
          isSelected
            ? "db-selection"
            : "db-text-muted"
        }`}
      >
        <span className={isSelected ? "db-text-primary" : "db-text-muted"}>null</span>
      </div>
    );
  }

  if (typeof value === "object") {
    return (
      <div
        className={`block min-h-10 w-full px-4 py-3 text-left transition outline-none ${
          isSelected ? "db-selection" : ""
        }`}
      >
        <pre
          className={`max-w-[32rem] whitespace-pre-wrap break-words text-xs ${
            isSelected ? "db-text-primary" : "db-text-secondary"
          }`}
        >
          {clipboardText}
        </pre>
      </div>
    );
  }

  return (
    <div
      className={`block min-h-10 w-full px-4 py-3 text-left transition outline-none ${
        isSelected
          ? "db-selection"
          : "db-text-primary"
      }`}
    >
      <span>{clipboardText}</span>
    </div>
  );
}

function serializeCellValueForClipboard(value: JsonValue) {
  if (value === null) {
    return "null";
  }

  if (typeof value === "object") {
    return JSON.stringify(value, null, 2);
  }

  return String(value);
}

function compareTableValues(left: JsonValue, right: JsonValue) {
  if (left === null && right === null) {
    return 0;
  }

  if (left === null) {
    return 1;
  }

  if (right === null) {
    return -1;
  }

  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }

  if (typeof left === "boolean" && typeof right === "boolean") {
    return Number(left) - Number(right);
  }

  return serializeCellValueForClipboard(left).localeCompare(
    serializeCellValueForClipboard(right),
    undefined,
    {
      numeric: true,
      sensitivity: "base",
    },
  );
}

function TableColumnHeader({
  column,
  tableColumn,
  showType,
  filterOpen,
  onToggleFilter,
}: {
  column: SqlResultColumn;
  tableColumn: TableColumn<TableRowData, unknown>;
  showType: boolean;
  filterOpen: boolean;
  onToggleFilter: () => void;
}) {
  const nullableLabel =
    column.nullable === true ? "nullable" : column.nullable === false ? "not null" : undefined;
  const sortingState = tableColumn.getIsSorted();
  const filterValue = String(tableColumn.getFilterValue() ?? "");
  const hasFilter = filterValue.trim().length > 0;

  function handleSortToggle() {
    if (sortingState === false) {
      tableColumn.toggleSorting(false);
      return;
    }

    if (sortingState === "asc") {
      tableColumn.toggleSorting(true);
      return;
    }

    tableColumn.clearSorting();
  }

  return (
    <div className="relative">
      <div className="flex items-start gap-2">
        <button
          type="button"
          className="db-text-secondary min-w-0 flex-1 text-left transition hover:text-[var(--db-text-primary)]"
          onClick={handleSortToggle}
          data-sort-column={column.key}
        >
          <div className="flex items-center gap-2">
            <span className="db-text-primary font-medium">{column.name}</span>
            <SortIndicator direction={sortingState} />
          </div>
          {showType ? (
            <div className="db-text-muted mt-1 text-[10px] uppercase tracking-[0.16em]">
              {column.dataType}
              {nullableLabel ? ` • ${nullableLabel}` : ""}
            </div>
          ) : null}
        </button>
        <button
          type="button"
          className={`mt-0.5 shrink-0 rounded-md border px-1.5 py-1 transition ${
            filterOpen || hasFilter
              ? "db-info-card"
              : "db-pill db-text-muted hover:text-[var(--db-text-primary)]"
          }`}
          onClick={(event) => {
            event.stopPropagation();
            onToggleFilter();
          }}
          aria-label={`Filter ${column.name}`}
          data-filter-button={column.key}
        >
          <FilterIcon />
        </button>
      </div>

      {filterOpen ? (
        <div
          className="db-panel absolute left-0 top-full z-20 mt-2 w-64 rounded-xl border p-3 shadow-[0_20px_48px_rgba(0,0,0,0.45)]"
          onClick={(event) => event.stopPropagation()}
        >
          <label
            className="db-text-muted block text-[10px] font-semibold uppercase tracking-[0.18em]"
            htmlFor={`filter-${column.key}`}
          >
            Filter {column.name}
          </label>
          <input
            id={`filter-${column.key}`}
            className="db-input mt-2 w-full rounded-lg px-3 py-2 text-sm"
            placeholder={`Contains ${column.name}`}
            autoFocus
            value={filterValue}
            onChange={(event) =>
              tableColumn.setFilterValue(event.currentTarget.value || undefined)
            }
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onToggleFilter();
              }
            }}
            data-filter-input={column.key}
          />
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="db-text-muted text-[11px]">
              Case-insensitive contains filter
            </span>
            {hasFilter ? (
              <button
                type="button"
                className="db-pill rounded-md px-2 py-1 text-[11px] uppercase tracking-[0.14em] transition"
                onClick={() => tableColumn.setFilterValue(undefined)}
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SortIndicator({
  direction,
}: {
  direction: false | "asc" | "desc";
}) {
  return (
    <span
      className={`inline-flex text-[10px] uppercase tracking-[0.18em] ${
        direction ? "db-text-secondary" : "db-text-subtle"
      }`}
      aria-hidden="true"
    >
      {direction === "asc" ? "A-Z" : direction === "desc" ? "Z-A" : "↕"}
    </span>
  );
}

function FilterIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1.5 2h9L7.25 5.8v3.1l-2.5 1V5.8L1.5 2Z" />
    </svg>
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
          className="db-pill rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.14em] transition"
          onClick={() => void copyAs("csv", csvText)}
        >
          {copied === "csv" ? "Copied" : "Copy CSV"}
        </button>
      ) : null}
      {jsonText ? (
        <button
          type="button"
          className="db-pill rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.14em] transition"
          onClick={() => void copyAs("json", jsonText)}
        >
          {copied === "json" ? "Copied" : "Copy JSON"}
        </button>
      ) : null}
    </div>
  );
}

function getResultSummary(result: QueryResultSetData) {
  switch (result.kind) {
    case "table":
      return { rows: result.rowCount };
    case "documents":
      return result.summary ?? { rows: result.rowCount };
    case "message":
      return result.summary;
  }
}

function truncateNodeId(id: string) {
  return id.length > 14 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id;
}
