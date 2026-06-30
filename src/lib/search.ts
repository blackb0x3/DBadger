import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";

import { readProjectEntries } from "./projectFiles";
import type {
  ProjectFileFilterMode,
  ProjectSearchFileResult,
  ProjectSearchMatch,
  ProjectSearchSummary,
} from "../types";

interface SearchProjectFilesOptions {
  caseSensitive?: boolean;
  replacement?: string;
  showHiddenFiles: boolean;
  fileFilterMode: ProjectFileFilterMode;
  signal?: AbortSignal;
}

export interface OpenProjectFileSnapshot {
  path: string;
  dirty: boolean;
}

export interface ProjectReplacementApplyResult {
  appliedFileCount: number;
  appliedReplacementCount: number;
  appliedFiles: string[];
  dirtyFiles: string[];
  changedFiles: string[];
  failedFiles: { path: string; message: string }[];
}

interface SearchRegexCompileSuccess {
  regex: RegExp;
}

interface SearchRegexCompileFailure {
  error: string;
}

const MAX_SEARCH_REGEX_LENGTH = 256;
const UNSAFE_NESTED_QUANTIFIER_REGEXES = [
  /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\s*[+*?{]/,
  /\((?:[^()\\]|\\.)*\{[^}]+}(?:[^()\\]|\\.)*\)\s*[+*?{]/,
];

export async function searchProjectFiles(
  rootPath: string,
  query: string,
  options: SearchProjectFilesOptions,
): Promise<ProjectSearchSummary> {
  const normalizedQuery = query.trim();

  if (normalizedQuery.length === 0) {
    return {
      files: [],
      scannedFileCount: 0,
      matchedFileCount: 0,
      totalMatchCount: 0,
    };
  }

  const compiled = compileSearchRegex(normalizedQuery, options.caseSensitive ?? false);

  if (!("regex" in compiled)) {
    throw new Error(compiled.error);
  }

  const searchRegex = compiled.regex;
  const results: ProjectSearchFileResult[] = [];
  let scannedFileCount = 0;
  let totalMatchCount = 0;

  async function scanDirectory(path: string): Promise<void> {
    assertNotAborted(options.signal);

    const entries = await readProjectEntries(path, {
      showHiddenFiles: options.showHiddenFiles,
      fileFilterMode: options.fileFilterMode,
    });

    for (const entry of entries) {
      assertNotAborted(options.signal);

      if (entry.kind === "directory") {
        try {
          await scanDirectory(entry.path);
        } catch (e) {
          if (e instanceof Error && e.name === "AbortError") throw e;
          // Skip directories that cannot be read (e.g. permission denied on .git)
        }
        continue;
      }

      scannedFileCount += 1;

      let content: string;
      try {
        content = await readTextFile(entry.path);
      } catch {
        continue;
      }

      const replacementPreview =
        options.replacement === undefined
          ? undefined
          : buildReplacementPreview(content, searchRegex, options.replacement);
      const matches =
        replacementPreview?.matches ??
        findSearchMatchesWithRegex(content, searchRegex);

      if (matches.length === 0) {
        continue;
      }

      totalMatchCount += matches.length;
      results.push({
        path: entry.path,
        relativePath: toRelativeProjectPath(rootPath, entry.path),
        content,
        matches,
        replacementContent: replacementPreview?.content,
        replacementCount: replacementPreview?.replacementCount,
      });
    }
  }

  await scanDirectory(rootPath);

  return {
    files: results,
    scannedFileCount,
    matchedFileCount: results.length,
    totalMatchCount,
  };
}

export function findSearchMatches(
  content: string,
  query: string,
  options?: { caseSensitive?: boolean },
): ProjectSearchMatch[] {
  if (query.length === 0) {
    return [];
  }

  const caseSensitive = options?.caseSensitive ?? false;
  const compiled = compileSearchRegex(query, caseSensitive);

  if (!("regex" in compiled)) {
    return [];
  }

  return findSearchMatchesWithRegex(content, compiled.regex);
}

export async function applyProjectReplacements(
  files: ProjectSearchFileResult[],
  options?: {
    paths?: string[];
    openFiles?: OpenProjectFileSnapshot[];
    onFileReplaced?: (path: string, content: string) => void;
  },
): Promise<ProjectReplacementApplyResult> {
  const pathSet = options?.paths ? new Set(options.paths) : undefined;
  const targets = files.filter((file) =>
    (!pathSet || pathSet.has(file.path)) &&
    file.replacementContent !== undefined &&
    (file.replacementCount ?? 0) > 0,
  );
  const openFileMap = new Map(
    (options?.openFiles ?? []).map((file) => [file.path, file]),
  );
  const dirtyFiles = targets
    .filter((file) => openFileMap.get(file.path)?.dirty)
    .map((file) => file.path);

  if (dirtyFiles.length > 0) {
    return {
      appliedFileCount: 0,
      appliedReplacementCount: 0,
      appliedFiles: [],
      dirtyFiles,
      changedFiles: [],
      failedFiles: [],
    };
  }

  const result: ProjectReplacementApplyResult = {
    appliedFileCount: 0,
    appliedReplacementCount: 0,
    appliedFiles: [],
    dirtyFiles: [],
    changedFiles: [],
    failedFiles: [],
  };

  for (const file of targets) {
    let currentContent: string;

    try {
      currentContent = await readTextFile(file.path);
    } catch (error) {
      result.failedFiles.push({
        path: file.path,
        message: extractApplyErrorMessage(error),
      });
      continue;
    }

    if (currentContent !== file.content) {
      result.changedFiles.push(file.path);
      continue;
    }

    const replacementContent = file.replacementContent ?? file.content;

    try {
      await writeTextFile(file.path, replacementContent);
    } catch (error) {
      result.failedFiles.push({
        path: file.path,
        message: extractApplyErrorMessage(error),
      });
      continue;
    }

    result.appliedFileCount += 1;
    result.appliedReplacementCount += file.replacementCount ?? file.matches.length;
    result.appliedFiles.push(file.path);
    options?.onFileReplaced?.(file.path, replacementContent);
  }

  return result;
}

function findSearchMatchesWithRegex(
  content: string,
  regex: RegExp,
): ProjectSearchMatch[] {
  const lines = content.split(/\r?\n/);
  const matches: ProjectSearchMatch[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineText = lines[lineIndex] ?? "";
    regex.lastIndex = 0;

    for (let match = regex.exec(lineText); match; match = regex.exec(lineText)) {
      matches.push({
        lineNumber: lineIndex + 1,
        column: match.index + 1,
        lineText,
      });

      if (match[0].length === 0) {
        regex.lastIndex += 1;
      }
    }
  }

  return matches;
}

function buildReplacementPreview(
  content: string,
  regex: RegExp,
  replacement: string,
): {
  content: string;
  matches: ProjectSearchMatch[];
  replacementCount: number;
} {
  const lines = content.split(/\r?\n/);
  const matches: ProjectSearchMatch[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineText = lines[lineIndex] ?? "";
    const lineMatches = findLineMatches(lineText, lineIndex + 1, regex);

    if (lineMatches.length === 0) {
      continue;
    }

    const replacementLineText = replaceLineMatches(lineText, regex, replacement);
    matches.push(
      ...lineMatches.map((match) => ({
        ...match,
        replacementLineText,
      })),
    );
  }

  return {
    content: replaceContentMatches(content, regex, replacement),
    matches,
    replacementCount: matches.length,
  };
}

function findLineMatches(
  lineText: string,
  lineNumber: number,
  regex: RegExp,
): ProjectSearchMatch[] {
  const matches: ProjectSearchMatch[] = [];
  regex.lastIndex = 0;

  for (let match = regex.exec(lineText); match; match = regex.exec(lineText)) {
    matches.push({
      lineNumber,
      column: match.index + 1,
      lineText,
    });

    if (match[0].length === 0) {
      regex.lastIndex += 1;
    }
  }

  return matches;
}

function replaceContentMatches(
  content: string,
  regex: RegExp,
  replacement: string,
) {
  return content
    .split(/(\r?\n)/)
    .map((segment) =>
      segment === "\n" || segment === "\r\n"
        ? segment
        : replaceLineMatches(segment, regex, replacement),
    )
    .join("");
}

function replaceLineMatches(
  lineText: string,
  regex: RegExp,
  replacement: string,
) {
  regex.lastIndex = 0;
  const nextLineText = lineText.replace(regex, replacement);
  regex.lastIndex = 0;
  return nextLineText;
}

function compileSearchRegex(
  query: string,
  caseSensitive: boolean,
): SearchRegexCompileSuccess | SearchRegexCompileFailure {
  if (query.length > MAX_SEARCH_REGEX_LENGTH) {
    return { error: "Search pattern is too long." };
  }

  if (UNSAFE_NESTED_QUANTIFIER_REGEXES.some((pattern) => pattern.test(query))) {
    return { error: "Search pattern was rejected because it may be unsafe." };
  }

  try {
    return { regex: new RegExp(query, caseSensitive ? "g" : "gi") };
  } catch {
    return { error: "Search pattern is not a valid regular expression." };
  }
}

function extractApplyErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unable to update file.";
}

function toRelativeProjectPath(rootPath: string, path: string) {
  const normalizedRoot = rootPath.replace(/[\\/]+$/, "");

  if (path === normalizedRoot) {
    return "";
  }

  if (path.startsWith(`${normalizedRoot}/`) || path.startsWith(`${normalizedRoot}\\`)) {
    return path.slice(normalizedRoot.length + 1);
  }

  return path;
}

function assertNotAborted(signal?: AbortSignal): asserts signal is AbortSignal | undefined {
  if (signal?.aborted) {
    const error = new Error("Search was cancelled.");
    error.name = "AbortError";
    throw error;
  }
}
