import { readTextFile } from "@tauri-apps/plugin-fs";

import { readProjectEntries } from "./projectFiles";
import type {
  ProjectFileFilterMode,
  ProjectSearchFileResult,
  ProjectSearchMatch,
  ProjectSearchSummary,
} from "../types";

interface SearchProjectFilesOptions {
  caseSensitive?: boolean;
  showHiddenFiles: boolean;
  fileFilterMode: ProjectFileFilterMode;
  signal?: AbortSignal;
}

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

      const matches = findSearchMatches(content, normalizedQuery, {
        caseSensitive: options.caseSensitive ?? false,
      });

      if (matches.length === 0) {
        continue;
      }

      totalMatchCount += matches.length;
      results.push({
        path: entry.path,
        relativePath: toRelativeProjectPath(rootPath, entry.path),
        matches,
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
  const normalizedQuery = caseSensitive ? query : query.toLowerCase();
  const lines = content.split(/\r?\n/);
  const matches: ProjectSearchMatch[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineText = lines[lineIndex] ?? "";
    const normalizedLine = caseSensitive ? lineText : lineText.toLowerCase();
    let fromIndex = 0;

    while (fromIndex <= normalizedLine.length - normalizedQuery.length) {
      const index = normalizedLine.indexOf(normalizedQuery, fromIndex);

      if (index === -1) {
        break;
      }

      matches.push({
        lineNumber: lineIndex + 1,
        column: index + 1,
        lineText,
      });

      fromIndex = index + Math.max(normalizedQuery.length, 1);
    }
  }

  return matches;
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
