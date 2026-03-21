import { useCallback, useEffect, useRef, useState } from "react";

import { searchProjectFiles } from "../lib/search";
import { extractErrorMessage } from "../types";
import type {
  ProjectFileFilterMode,
  ProjectSearchFileResult,
  WorkspaceProject,
} from "../types";

export interface ProjectSearchState {
  query: string;
  submittedQuery: string;
  caseSensitive: boolean;
  running: boolean;
  files: ProjectSearchFileResult[];
  scannedFileCount: number;
  matchedFileCount: number;
  totalMatchCount: number;
  error?: string;
}

const DEFAULT_SEARCH_STATE: ProjectSearchState = {
  query: "",
  submittedQuery: "",
  caseSensitive: false,
  running: false,
  files: [],
  scannedFileCount: 0,
  matchedFileCount: 0,
  totalMatchCount: 0,
  error: undefined,
};

export function useProjectSearch(options: {
  project?: WorkspaceProject;
  showHiddenFiles: boolean;
  fileFilterMode: ProjectFileFilterMode;
}) {
  const [state, setState] = useState<ProjectSearchState>(DEFAULT_SEARCH_STATE);
  const abortControllerRef = useRef<AbortController | null>(null);

  const cancelSearch = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setState((current) => ({
      ...current,
      running: false,
    }));
  }, []);

  const setQuery = useCallback((query: string) => {
    setState((current) => ({
      ...current,
      query,
    }));
  }, []);

  const setCaseSensitive = useCallback((caseSensitive: boolean) => {
    setState((current) => ({
      ...current,
      caseSensitive,
    }));
  }, []);

  const clearSearch = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setState(DEFAULT_SEARCH_STATE);
  }, []);

  useEffect(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setState(DEFAULT_SEARCH_STATE);
  }, [options.project?.rootPath]);

  const runSearch = useCallback(async () => {
    const project = options.project;
    const query = state.query.trim();

    if (!project || query.length === 0) {
      setState((current) => ({
        ...current,
        submittedQuery: query,
        running: false,
        files: [],
        scannedFileCount: 0,
        matchedFileCount: 0,
        totalMatchCount: 0,
        error: undefined,
      }));
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setState((current) => ({
      ...current,
      submittedQuery: query,
      running: true,
      error: undefined,
    }));

    try {
      const summary = await searchProjectFiles(project.rootPath, query, {
        caseSensitive: state.caseSensitive,
        showHiddenFiles: options.showHiddenFiles,
        fileFilterMode: options.fileFilterMode,
        signal: controller.signal,
      });

      if (abortControllerRef.current !== controller) {
        return;
      }

      setState((current) => ({
        ...current,
        running: false,
        files: summary.files,
        scannedFileCount: summary.scannedFileCount,
        matchedFileCount: summary.matchedFileCount,
        totalMatchCount: summary.totalMatchCount,
        error: undefined,
      }));
      abortControllerRef.current = null;
    } catch (error) {
      if (controller.signal.aborted || abortControllerRef.current !== controller) {
        return;
      }

      setState((current) => ({
        ...current,
        running: false,
        files: [],
        scannedFileCount: 0,
        matchedFileCount: 0,
        totalMatchCount: 0,
        error: extractErrorMessage(error),
      }));
      abortControllerRef.current = null;
    }
  }, [
    options.fileFilterMode,
    options.project,
    options.showHiddenFiles,
    state.caseSensitive,
    state.query,
  ]);

  return {
    searchState: state,
    setSearchQuery: setQuery,
    setSearchCaseSensitive: setCaseSensitive,
    clearSearch,
    runSearch,
    cancelSearch,
  };
}
