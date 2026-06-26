import type {
  EditorColorScheme,
  QueryResultOutputFormat,
  QueryResultSet,
} from "../../types";
import { getResultTableModel, toTableJsonValue } from "../../lib/resultFormats";
import { GraphResultsView } from "./GraphResultsView";
import { JsonResultsView, MessageResultsView } from "./JsonResultsView";
import { TableResultsView } from "./TableResultsView";

interface ResultSetBodyProps {
  resultSet: QueryResultSet;
  format: QueryResultOutputFormat | null;
  showColumnTypes: boolean;
  showRowNumbers: boolean;
  editorColorScheme: EditorColorScheme;
}

export function ResultSetBody({
  resultSet,
  format,
  showColumnTypes,
  showRowNumbers,
  editorColorScheme,
}: ResultSetBodyProps) {
  switch (resultSet.result.kind) {
    case "message":
      return <MessageResultsView result={resultSet.result} />;
    case "table":
      if (format === "json") {
        return (
          <JsonResultsView
            value={toTableJsonValue(resultSet.result.columns, resultSet.result.rows)}
            editorColorScheme={editorColorScheme}
          />
        );
      }

      return (
        <TableResultsView
          columns={resultSet.result.columns}
          rows={resultSet.result.rows}
          message={resultSet.result.message}
          showColumnTypes={showColumnTypes}
          showRowNumbers={showRowNumbers}
        />
      );
    case "documents":
      if (format === "graph") {
        return <GraphResultsView graph={resultSet.result.graph ?? undefined} />;
      }
      if (format === "table") {
        const tableModel = getResultTableModel(resultSet);
        if (tableModel) {
          return (
            <TableResultsView
              columns={tableModel.columns}
              rows={tableModel.rows}
              showColumnTypes={false}
              showRowNumbers={showRowNumbers}
            />
          );
        }
      }

      return (
        <JsonResultsView
          value={resultSet.result.documents}
          editorColorScheme={editorColorScheme}
        />
      );
  }
}
