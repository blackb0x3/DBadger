import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type Column as TableColumn,
  type ColumnDef,
  type ColumnFiltersState,
  type FilterFn,
  type SortingFn,
  type SortingState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  createContext,
  useDeferredValue,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

import type { JsonValue, SqlResultColumn } from "../../types";

interface TableResultsViewProps {
  columns: SqlResultColumn[];
  rows: Record<string, JsonValue>[];
  message?: string | null;
  showColumnTypes: boolean;
  showRowNumbers: boolean;
  pageSize?: number;
}

interface SelectedTableCell {
  rowIndex: number;
  columnKey: string;
  clipboardText: string;
}

type TableRowData = Record<string, JsonValue>;

const ROW_HEIGHT = 40;
const DEFAULT_TABLE_PAGE_SIZE = 1_000;
const SelectedCellContext = createContext<SelectedTableCell | null>(null);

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

export function TableResultsView({
  columns: resultColumns,
  rows,
  message,
  showColumnTypes,
  showRowNumbers,
  pageSize = DEFAULT_TABLE_PAGE_SIZE,
}: TableResultsViewProps) {
  const [selectedCell, setSelectedCell] = useState<SelectedTableCell | null>(null);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [openFilterColumnKey, setOpenFilterColumnKey] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const deferredRows = useDeferredValue(rows);
  const pageCount = Math.max(1, Math.ceil(deferredRows.length / pageSize));
  const safePageIndex = Math.min(pageIndex, pageCount - 1);
  const pageStart = safePageIndex * pageSize;
  const pageRows = useMemo(
    () => deferredRows.slice(pageStart, pageStart + pageSize),
    [deferredRows, pageSize, pageStart],
  );
  const pageEnd = Math.min(pageStart + pageRows.length, deferredRows.length);
  const isRowsPending = deferredRows !== rows;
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
            rowIndex={pageStart + row.index}
            columnKey={column.key}
          />
        ),
      })),
    [openFilterColumnKey, pageStart, resultColumns, showColumnTypes],
  );

  const table = useReactTable({
    data: pageRows,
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
    setPageIndex(0);
  }, [resultColumns, rows]);

  useEffect(() => {
    setSelectedCell(null);
  }, [columnFilters, pageIndex, sorting]);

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
      <div className="h-full min-h-0">
        {message || pageCount > 1 || isRowsPending ? (
          <div className="db-panel-soft db-text-secondary flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2 text-xs">
            <div className="space-y-1">
              {message ? <p>{message}</p> : null}
              {isRowsPending ? <p>Preparing latest rows…</p> : null}
              {pageCount > 1 ? (
                <p>
                  Showing rows {pageStart + 1}-{pageEnd} of {deferredRows.length}
                </p>
              ) : null}
            </div>
            {pageCount > 1 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="db-pill rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.14em] transition disabled:opacity-45"
                  disabled={safePageIndex === 0}
                  onClick={() => setPageIndex((current) => Math.max(0, current - 1))}
                >
                  Previous
                </button>
                <span className="db-text-muted uppercase tracking-[0.14em]">
                  Page {safePageIndex + 1} of {pageCount}
                </span>
                <button
                  type="button"
                  className="db-pill rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.14em] transition disabled:opacity-45"
                  disabled={safePageIndex >= pageCount - 1}
                  onClick={() =>
                    setPageIndex((current) => Math.min(pageCount - 1, current + 1))
                  }
                >
                  Next
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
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
                        {pageStart + virtualRow.index + 1}
                      </td>
                    ) : null}
                    {row.getVisibleCells().map((cell) => {
                      const isSelected =
                        selectedCell?.rowIndex === pageStart + row.index &&
                        selectedCell?.columnKey === cell.column.id;
                      const cellValue = cell.getValue<JsonValue>();

                      return (
                        <td
                          key={cell.id}
                          className={`db-table-cell cursor-pointer border-r p-0 align-top last:border-r-0 ${
                            isSelected ? "db-selection" : ""
                          }`}
                          onClick={(event) =>
                            handleSelectCell(
                              pageStart + row.index,
                              cell.column.id,
                              cellValue,
                              event,
                            )
                          }
                          data-row-index={pageStart + row.index}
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
      </div>
    </SelectedCellContext.Provider>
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
          isSelected ? "db-selection" : "db-text-muted"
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
        isSelected ? "db-selection" : "db-text-primary"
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
