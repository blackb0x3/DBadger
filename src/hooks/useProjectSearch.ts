import { useCallback, useEffect, useRef, useState } from "react";

import {
  applyProjectLineReplacement,
  applyProjectReplacement,
  applyProjectReplacements,
  buildProjectSearchFileResult,
  searchProjectFiles,
  type OpenProjectFileSnapshot,
  type ProjectReplacementApplyResult,
} from "../lib/search";
import { extractErrorMessage } from "../types";
import type {
  ProjectFileFilterMode,
  ProjectSearchFileResult,
  WorkspaceProject,
} from "../types";

const AUTO_REFRESH_DELAY_MS = 300;

export interface ProjectSearchState {
  query: string;
  submittedQuery: string;
  replacement: string;
  submittedReplacement: string;
  submittedCaseSensitive: boolean;
  caseSensitive: boolean;
  running: boolean;
  applying: boolean;
  files: ProjectSearchFileResult[];
  scannedFileCount: number;
  matchedFileCount: number;
  totalMatchCount: number;
  applyResult?: ProjectReplacementApplyResult;
  error?: string;
}

const DEFAULT_SEARCH_STATE: ProjectSearchState = {
  query: "",
  submittedQuery: "",
  replacement: "",
  submittedReplacement: "",
  submittedCaseSensitive: false,
  caseSensitive: false,
  running: false,
  applying: false,
  files: [],
  scannedFileCount: 0,
  matchedFileCount: 0,
  totalMatchCount: 0,
  applyResult: undefined,
  error: undefined,
};

export function useProjectSearch(options: {
  project?: WorkspaceProject;
  showHiddenFiles: boolean;
  fileFilterMode: ProjectFileFilterMode;
  autoRefresh: boolean;
  openFiles?: OpenProjectFileSnapshot[];
  onFileReplaced?: (path: string, content: string) => void;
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
      applyResult: undefined,
      error: undefined,
    }));
  }, []);

  const setReplacement = useCallback((replacement: string) => {
    setState((current) => ({
      ...current,
      replacement,
      applyResult: undefined,
      error: undefined,
    }));
  }, []);

  const setCaseSensitive = useCallback((caseSensitive: boolean) => {
    setState((current) => ({
      ...current,
      caseSensitive,
      applyResult: undefined,
      error: undefined,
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
        submittedReplacement: current.replacement,
        submittedCaseSensitive: current.caseSensitive,
        running: false,
        applying: false,
        files: [],
        scannedFileCount: 0,
        matchedFileCount: 0,
        totalMatchCount: 0,
        applyResult: undefined,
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
      submittedReplacement: current.replacement,
      submittedCaseSensitive: state.caseSensitive,
      running: true,
      applying: false,
      applyResult: undefined,
      error: undefined,
    }));

    try {
      const summary = await searchProjectFiles(project.rootPath, query, {
        caseSensitive: state.caseSensitive,
        replacement: state.replacement,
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
        applyResult: undefined,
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
        applyResult: undefined,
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
    state.replacement,
  ]);

  useEffect(() => {
    if (
      !options.autoRefresh ||
      !options.project
    ) {
      return;
    }

    if (state.query.trim().length === 0) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setState((current) => {
        if (
          !current.running &&
          !current.applying &&
          current.submittedQuery.length === 0 &&
          current.files.length === 0 &&
          current.scannedFileCount === 0 &&
          current.matchedFileCount === 0 &&
          current.totalMatchCount === 0 &&
          current.applyResult === undefined &&
          current.error === undefined
        ) {
          return current;
        }

        return {
          ...current,
          submittedQuery: "",
          submittedReplacement: current.replacement,
          submittedCaseSensitive: current.caseSensitive,
          running: false,
          applying: false,
          files: [],
          scannedFileCount: 0,
          matchedFileCount: 0,
          totalMatchCount: 0,
          applyResult: undefined,
          error: undefined,
        };
      });
      return;
    }

    const timeoutId = setTimeout(() => {
      void runSearch();
    }, AUTO_REFRESH_DELAY_MS);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [
    options.autoRefresh,
    options.project,
    runSearch,
    state.query,
  ]);

  const applyReplacements = useCallback(async (paths?: string[]) => {
    if (state.running || state.applying) {
      return;
    }

    if (
      state.query.trim() !== state.submittedQuery ||
      state.replacement !== state.submittedReplacement ||
      state.caseSensitive !== state.submittedCaseSensitive
    ) {
      setState((current) => ({
        ...current,
        error: "Run Find before replacing with the current values.",
      }));
      return;
    }

    const targetFiles = paths
      ? state.files.filter((file) => paths.includes(file.path))
      : state.files;

    if (targetFiles.length === 0) {
      return;
    }

    setState((current) => ({
      ...current,
      applying: true,
      applyResult: undefined,
      error: undefined,
    }));

    try {
      const applyResult = await applyProjectReplacements(state.files, {
        paths,
        openFiles: options.openFiles,
        onFileReplaced: options.onFileReplaced,
      });
      const appliedPathSet = new Set(applyResult.appliedFiles);
      const remainingFiles = state.files.filter(
        (file) => !appliedPathSet.has(file.path),
      );
      const nextTotalMatchCount = remainingFiles.reduce(
        (total, file) => total + file.matches.length,
        0,
      );

      setState((current) => ({
        ...current,
        applying: false,
        files: remainingFiles,
        matchedFileCount: remainingFiles.length,
        totalMatchCount: nextTotalMatchCount,
        applyResult,
        error: undefined,
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        applying: false,
        applyResult: undefined,
        error: extractErrorMessage(error),
      }));
    }
  }, [
    options.onFileReplaced,
    options.openFiles,
    state.applying,
    state.caseSensitive,
    state.files,
    state.query,
    state.replacement,
    state.running,
    state.submittedCaseSensitive,
    state.submittedQuery,
    state.submittedReplacement,
  ]);

  const applyReplacement = useCallback(async (
    path: string,
    occurrenceIndex: number,
  ) => {
    if (state.running || state.applying) {
      return;
    }

    if (
      state.query.trim() !== state.submittedQuery ||
      state.replacement !== state.submittedReplacement ||
      state.caseSensitive !== state.submittedCaseSensitive
    ) {
      setState((current) => ({
        ...current,
        error: "Run Find before replacing with the current values.",
      }));
      return;
    }

    if (!state.files.some((file) =>
      file.path === path &&
      file.matches.some((match) => match.occurrenceIndex === occurrenceIndex),
    )) {
      return;
    }

    setState((current) => ({
      ...current,
      applying: true,
      applyResult: undefined,
      error: undefined,
    }));

    try {
      const applyResult = await applyProjectReplacement(
        state.files,
        { path, occurrenceIndex },
        {
          openFiles: options.openFiles,
          onFileReplaced: options.onFileReplaced,
        },
      );
      const appliedContent = applyResult.appliedFileContents.find(
        (file) => file.path === path,
      );
      const nextFiles = state.files.flatMap((file) => {
        if (!appliedContent || file.path !== path || !options.project) {
          return [file];
        }

        const nextFile = buildProjectSearchFileResult(
          options.project.rootPath,
          file.path,
          appliedContent.content,
          state.submittedQuery,
          {
            caseSensitive: state.submittedCaseSensitive,
            replacement: state.submittedReplacement,
          },
        );

        return nextFile ? [nextFile] : [];
      });
      const nextTotalMatchCount = nextFiles.reduce(
        (total, file) => total + file.matches.length,
        0,
      );

      setState((current) => ({
        ...current,
        applying: false,
        files: nextFiles,
        matchedFileCount: nextFiles.length,
        totalMatchCount: nextTotalMatchCount,
        applyResult,
        error: undefined,
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        applying: false,
        applyResult: undefined,
        error: extractErrorMessage(error),
      }));
    }
  }, [
    options.onFileReplaced,
    options.openFiles,
    options.project,
    state.applying,
    state.caseSensitive,
    state.files,
    state.query,
    state.replacement,
    state.running,
    state.submittedCaseSensitive,
    state.submittedQuery,
    state.submittedReplacement,
  ]);

  const applyLineReplacement = useCallback(async (
    path: string,
    lineNumber: number,
  ) => {
    if (state.running || state.applying) {
      return;
    }

    if (
      state.query.trim() !== state.submittedQuery ||
      state.replacement !== state.submittedReplacement ||
      state.caseSensitive !== state.submittedCaseSensitive
    ) {
      setState((current) => ({
        ...current,
        error: "Run Find before replacing with the current values.",
      }));
      return;
    }

    if (!state.files.some((file) =>
      file.path === path &&
      file.matches.some((match) => match.lineNumber === lineNumber),
    )) {
      return;
    }

    setState((current) => ({
      ...current,
      applying: true,
      applyResult: undefined,
      error: undefined,
    }));

    try {
      const applyResult = await applyProjectLineReplacement(
        state.files,
        { path, lineNumber },
        {
          openFiles: options.openFiles,
          onFileReplaced: options.onFileReplaced,
        },
      );
      const appliedContent = applyResult.appliedFileContents.find(
        (file) => file.path === path,
      );
      const nextFiles = state.files.flatMap((file) => {
        if (!appliedContent || file.path !== path || !options.project) {
          return [file];
        }

        const nextFile = buildProjectSearchFileResult(
          options.project.rootPath,
          file.path,
          appliedContent.content,
          state.submittedQuery,
          {
            caseSensitive: state.submittedCaseSensitive,
            replacement: state.submittedReplacement,
          },
        );

        return nextFile ? [nextFile] : [];
      });
      const nextTotalMatchCount = nextFiles.reduce(
        (total, file) => total + file.matches.length,
        0,
      );

      setState((current) => ({
        ...current,
        applying: false,
        files: nextFiles,
        matchedFileCount: nextFiles.length,
        totalMatchCount: nextTotalMatchCount,
        applyResult,
        error: undefined,
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        applying: false,
        applyResult: undefined,
        error: extractErrorMessage(error),
      }));
    }
  }, [
    options.onFileReplaced,
    options.openFiles,
    options.project,
    state.applying,
    state.caseSensitive,
    state.files,
    state.query,
    state.replacement,
    state.running,
    state.submittedCaseSensitive,
    state.submittedQuery,
    state.submittedReplacement,
  ]);

  return {
    searchState: state,
    setSearchQuery: setQuery,
    setSearchReplacement: setReplacement,
    setSearchCaseSensitive: setCaseSensitive,
    clearSearch,
    runSearch,
    cancelSearch,
    applyReplacements,
    applyReplacement,
    applyLineReplacement,
  };
}
