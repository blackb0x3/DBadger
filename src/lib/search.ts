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
  appliedFileContents: { path: string; content: string }[];
  dirtyFiles: string[];
  changedFiles: string[];
  failedFiles: { path: string; message: string }[];
}

export interface ProjectReplacementTarget {
  path: string;
  occurrenceIndex: number;
}

export interface ProjectLineReplacementTarget {
  path: string;
  lineNumber: number;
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

      const fileResult = buildProjectSearchFileResultWithRegex({
        rootPath,
        path: entry.path,
        content,
        regex: searchRegex,
        replacement: options.replacement,
      });

      if (!fileResult) {
        continue;
      }

      totalMatchCount += fileResult.matches.length;
      results.push(fileResult);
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

export function buildProjectSearchFileResult(
  rootPath: string,
  path: string,
  content: string,
  query: string,
  options: {
    caseSensitive?: boolean;
    replacement?: string;
  },
): ProjectSearchFileResult | undefined {
  const normalizedQuery = query.trim();

  if (normalizedQuery.length === 0) {
    return undefined;
  }

  const compiled = compileSearchRegex(
    normalizedQuery,
    options.caseSensitive ?? false,
  );

  if (!("regex" in compiled)) {
    throw new Error(compiled.error);
  }

  return buildProjectSearchFileResultWithRegex({
    rootPath,
    path,
    content,
    regex: compiled.regex,
    replacement: options.replacement,
  });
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
      appliedFileContents: [],
      dirtyFiles,
      changedFiles: [],
      failedFiles: [],
    };
  }

  const result: ProjectReplacementApplyResult = {
    appliedFileCount: 0,
    appliedReplacementCount: 0,
    appliedFiles: [],
    appliedFileContents: [],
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
    result.appliedFileContents.push({
      path: file.path,
      content: replacementContent,
    });
    options?.onFileReplaced?.(file.path, replacementContent);
  }

  return result;
}

export async function applyProjectReplacement(
  files: ProjectSearchFileResult[],
  target: ProjectReplacementTarget,
  options?: {
    openFiles?: OpenProjectFileSnapshot[];
    onFileReplaced?: (path: string, content: string) => void;
  },
): Promise<ProjectReplacementApplyResult> {
  const result: ProjectReplacementApplyResult = {
    appliedFileCount: 0,
    appliedReplacementCount: 0,
    appliedFiles: [],
    appliedFileContents: [],
    dirtyFiles: [],
    changedFiles: [],
    failedFiles: [],
  };
  const file = files.find((candidate) => candidate.path === target.path);
  const match = file?.matches.find(
    (candidate) => candidate.occurrenceIndex === target.occurrenceIndex,
  );

  if (!file || !match) {
    return result;
  }

  const openFile = (options?.openFiles ?? []).find(
    (candidate) => candidate.path === file.path,
  );

  if (openFile?.dirty) {
    return {
      ...result,
      dirtyFiles: [file.path],
    };
  }

  let currentContent: string;

  try {
    currentContent = await readTextFile(file.path);
  } catch (error) {
    result.failedFiles.push({
      path: file.path,
      message: extractApplyErrorMessage(error),
    });
    return result;
  }

  if (currentContent !== file.content) {
    result.changedFiles.push(file.path);
    return result;
  }

  const replacementContent = replaceSingleMatchInContent(file.content, match);

  if (replacementContent === undefined) {
    result.failedFiles.push({
      path: file.path,
      message: "Unable to replace the selected match from the current preview.",
    });
    return result;
  }

  try {
    await writeTextFile(file.path, replacementContent);
  } catch (error) {
    result.failedFiles.push({
      path: file.path,
      message: extractApplyErrorMessage(error),
    });
    return result;
  }

  result.appliedFileCount = 1;
  result.appliedReplacementCount = 1;
  result.appliedFiles.push(file.path);
  result.appliedFileContents.push({
    path: file.path,
    content: replacementContent,
  });
  options?.onFileReplaced?.(file.path, replacementContent);

  return result;
}

export async function applyProjectLineReplacement(
  files: ProjectSearchFileResult[],
  target: ProjectLineReplacementTarget,
  options?: {
    openFiles?: OpenProjectFileSnapshot[];
    onFileReplaced?: (path: string, content: string) => void;
  },
): Promise<ProjectReplacementApplyResult> {
  const result: ProjectReplacementApplyResult = {
    appliedFileCount: 0,
    appliedReplacementCount: 0,
    appliedFiles: [],
    appliedFileContents: [],
    dirtyFiles: [],
    changedFiles: [],
    failedFiles: [],
  };
  const file = files.find((candidate) => candidate.path === target.path);
  const lineMatches = file?.matches.filter(
    (candidate) => candidate.lineNumber === target.lineNumber,
  ) ?? [];

  if (!file || lineMatches.length === 0) {
    return result;
  }

  const openFile = (options?.openFiles ?? []).find(
    (candidate) => candidate.path === file.path,
  );

  if (openFile?.dirty) {
    return {
      ...result,
      dirtyFiles: [file.path],
    };
  }

  let currentContent: string;

  try {
    currentContent = await readTextFile(file.path);
  } catch (error) {
    result.failedFiles.push({
      path: file.path,
      message: extractApplyErrorMessage(error),
    });
    return result;
  }

  if (currentContent !== file.content) {
    result.changedFiles.push(file.path);
    return result;
  }

  const replacementContent = replaceLineInContent(file.content, lineMatches);

  if (replacementContent === undefined) {
    result.failedFiles.push({
      path: file.path,
      message: "Unable to replace the selected line from the current preview.",
    });
    return result;
  }

  try {
    await writeTextFile(file.path, replacementContent);
  } catch (error) {
    result.failedFiles.push({
      path: file.path,
      message: extractApplyErrorMessage(error),
    });
    return result;
  }

  result.appliedFileCount = 1;
  result.appliedReplacementCount = lineMatches.length;
  result.appliedFiles.push(file.path);
  result.appliedFileContents.push({
    path: file.path,
    content: replacementContent,
  });
  options?.onFileReplaced?.(file.path, replacementContent);

  return result;
}

function buildProjectSearchFileResultWithRegex({
  rootPath,
  path,
  content,
  regex,
  replacement,
}: {
  rootPath: string;
  path: string;
  content: string;
  regex: RegExp;
  replacement?: string;
}): ProjectSearchFileResult | undefined {
  const replacementPreview =
    replacement === undefined
      ? undefined
      : buildReplacementPreview(content, regex, replacement);
  const matches =
    replacementPreview?.matches ??
    findSearchMatchesWithRegex(content, regex);

  if (matches.length === 0) {
    return undefined;
  }

  return {
    path,
    relativePath: toRelativeProjectPath(rootPath, path),
    content,
    matches,
    replacementContent: replacementPreview?.content,
    replacementCount: replacementPreview?.replacementCount,
  };
}

function findSearchMatchesWithRegex(
  content: string,
  regex: RegExp,
): ProjectSearchMatch[] {
  const lines = content.split(/\r?\n/);
  const matches: ProjectSearchMatch[] = [];
  let occurrenceIndex = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineText = lines[lineIndex] ?? "";
    const lineMatches = findLineMatches(lineText, lineIndex + 1, regex, {
      occurrenceIndex,
    });
    occurrenceIndex += lineMatches.length;
    matches.push(...lineMatches);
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
  let occurrenceIndex = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineText = lines[lineIndex] ?? "";
    const lineMatches = findLineMatches(lineText, lineIndex + 1, regex, {
      occurrenceIndex,
      replacement,
    });
    occurrenceIndex += lineMatches.length;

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
  options?: {
    occurrenceIndex?: number;
    replacement?: string;
  },
): ProjectSearchMatch[] {
  const matches: ProjectSearchMatch[] = [];
  let occurrenceIndex = options?.occurrenceIndex ?? 0;
  regex.lastIndex = 0;

  for (let match = regex.exec(lineText); match; match = regex.exec(lineText)) {
    const searchMatch: ProjectSearchMatch = {
      occurrenceIndex,
      lineNumber,
      column: match.index + 1,
      lineText,
      matchText: match[0],
    };

    if (options?.replacement !== undefined) {
      searchMatch.replacementText = expandReplacement(
        options.replacement,
        match,
        lineText,
      );
    }

    matches.push(searchMatch);
    occurrenceIndex += 1;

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

function replaceSingleMatchInContent(
  content: string,
  match: ProjectSearchMatch,
) {
  if (match.matchText === undefined || match.replacementText === undefined) {
    return undefined;
  }

  const lineStarts = getLineStartOffsets(content);
  const start = lineStarts[match.lineNumber - 1];

  if (start === undefined) {
    return undefined;
  }

  const matchStart = start + match.column - 1;
  const matchEnd = matchStart + match.matchText.length;

  if (content.slice(matchStart, matchEnd) !== match.matchText) {
    return undefined;
  }

  return `${content.slice(0, matchStart)}${match.replacementText}${content.slice(matchEnd)}`;
}

function replaceLineInContent(
  content: string,
  lineMatches: ProjectSearchMatch[],
) {
  const firstMatch = lineMatches[0];

  if (
    !firstMatch ||
    firstMatch.replacementLineText === undefined ||
    !lineMatches.every((match) =>
      match.lineNumber === firstMatch.lineNumber &&
      match.lineText === firstMatch.lineText &&
      match.replacementLineText === firstMatch.replacementLineText,
    )
  ) {
    return undefined;
  }

  const lineStarts = getLineStartOffsets(content);
  const start = lineStarts[firstMatch.lineNumber - 1];

  if (start === undefined) {
    return undefined;
  }

  const end = start + firstMatch.lineText.length;

  if (content.slice(start, end) !== firstMatch.lineText) {
    return undefined;
  }

  return `${content.slice(0, start)}${firstMatch.replacementLineText}${content.slice(end)}`;
}

function getLineStartOffsets(content: string) {
  const starts = [0];

  for (let index = 0; index < content.length; index += 1) {
    if (content[index] === "\n") {
      starts.push(index + 1);
    }
  }

  return starts;
}

function expandReplacement(
  replacement: string,
  match: RegExpExecArray,
  input: string,
) {
  return replacement.replace(/\$([$&`']|<([A-Za-z][A-Za-z0-9_]*)>|(\d{1,2}))/g, (
    token,
    operator: string,
    groupName: string | undefined,
    captureDigits: string | undefined,
  ) => {
    if (operator === "$") return "$";
    if (operator === "&") return match[0];
    if (operator === "`") return input.slice(0, match.index);
    if (operator === "'") return input.slice(match.index + match[0].length);

    if (groupName !== undefined) {
      if (!match.groups || !(groupName in match.groups)) {
        return token;
      }

      return match.groups[groupName] ?? "";
    }

    if (captureDigits === undefined) {
      return token;
    }

    const captureCount = match.length - 1;
    const twoDigitCapture = Number(captureDigits);

    if (
      captureDigits.length === 2 &&
      twoDigitCapture > 0 &&
      twoDigitCapture <= captureCount
    ) {
      return match[twoDigitCapture] ?? "";
    }

    const firstDigitCapture = Number(captureDigits[0]);

    if (firstDigitCapture > 0 && firstDigitCapture <= captureCount) {
      return `${match[firstDigitCapture] ?? ""}${captureDigits.slice(1)}`;
    }

    return token;
  });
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
