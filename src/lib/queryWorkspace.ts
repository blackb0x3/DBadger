import type {
  AppSettings,
  QueryExecutionResult,
  QueryResultsUiState,
  QueryTab,
  QueryTabExecutionState,
  QueryWorkspaceTab,
} from "../types";

export function createDefaultQueryExecutionState(): QueryTabExecutionState {
  return { status: "idle" };
}

export function createDefaultResultsUiState(): QueryResultsUiState {
  return {
    activeViewId: undefined,
    labelOverrides: {},
    editingTabId: null,
    selectedFormats: {},
  };
}

export function createInitialResultsUiState(
  result: QueryExecutionResult,
  settings: AppSettings,
): QueryResultsUiState {
  return {
    ...createDefaultResultsUiState(),
    activeViewId:
      settings.results.initialActivePane === "logs" && result.logs.length > 0
        ? "logs"
        : result.resultSets[0]?.id ??
          (result.logs.length > 0 ? "logs" : undefined),
  };
}

export function createQueryWorkspaceTab(tab: QueryTab): QueryWorkspaceTab {
  return {
    tab,
    execution: createDefaultQueryExecutionState(),
    resultsUi: createDefaultResultsUiState(),
  };
}
