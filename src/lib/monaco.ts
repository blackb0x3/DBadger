import type { Monaco } from "@monaco-editor/react";
import type { editor, languages, Position } from "monaco-editor";

import {
  ensureEntitiesLoaded,
  getCompletionEntities,
  CYPHER_KEYWORDS,
  SQL_KEYWORDS,
  type CompletionEntity,
} from "./completions";
import { logger } from "./logger";
import type { SchemaNodeKind } from "../types";

let didInit = false;

const DARK_JSON_STRING_FOREGROUND = "ce9178";
const LIGHT_JSON_STRING_FOREGROUND = "0451a5";

const MONACO_THEMES: Record<string, editor.IStandaloneThemeData> = {
  "dbadger-dark": {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "f2b36f" },
      { token: "identifier", foreground: "cdd9f1" },
      { token: "string", foreground: DARK_JSON_STRING_FOREGROUND },
      { token: "string.sql", foreground: DARK_JSON_STRING_FOREGROUND },
      { token: "number", foreground: "79c7ff" },
      { token: "variable", foreground: "ff8aa0" },
    ],
    colors: {
      "editor.background": "#111726",
      "editor.lineHighlightBackground": "#1a2236",
      "editor.selectionBackground": "#2d436e",
      "editor.inactiveSelectionBackground": "#20314d",
      "editorCursor.foreground": "#f6f7fb",
      "editorIndentGuide.background1": "#22304b",
      "editorIndentGuide.activeBackground1": "#34517f",
    },
  },
  "visual-studio-dark": {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "569cd6" },
      { token: "identifier", foreground: "d4d4d4" },
      { token: "string", foreground: DARK_JSON_STRING_FOREGROUND },
      { token: "string.sql", foreground: DARK_JSON_STRING_FOREGROUND },
      { token: "number", foreground: "b5cea8" },
      { token: "variable", foreground: "9cdcfe" },
    ],
    colors: {
      "editor.background": "#1e1e1e",
      "editor.lineHighlightBackground": "#2a2d2e",
      "editor.selectionBackground": "#264f78",
      "editor.inactiveSelectionBackground": "#3a3d41",
      "editorCursor.foreground": "#aeafad",
      "editorIndentGuide.background1": "#404040",
      "editorIndentGuide.activeBackground1": "#707070",
    },
  },
  "visual-studio-light": {
    base: "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "0000ff" },
      { token: "identifier", foreground: "1f1f1f" },
      { token: "string", foreground: LIGHT_JSON_STRING_FOREGROUND },
      { token: "string.sql", foreground: LIGHT_JSON_STRING_FOREGROUND },
      { token: "number", foreground: "098658" },
      { token: "variable", foreground: "001080" },
    ],
    colors: {
      "editor.background": "#ffffff",
      "editor.lineHighlightBackground": "#f5f5f5",
      "editor.selectionBackground": "#add6ff",
      "editor.inactiveSelectionBackground": "#e5ebf1",
      "editorCursor.foreground": "#000000",
      "editorIndentGuide.background1": "#d0d0d0",
      "editorIndentGuide.activeBackground1": "#9f9f9f",
    },
  },
  "jetbrains-darcula": {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "cc7832" },
      { token: "identifier", foreground: "a9b7c6" },
      { token: "string", foreground: DARK_JSON_STRING_FOREGROUND },
      { token: "string.sql", foreground: DARK_JSON_STRING_FOREGROUND },
      { token: "number", foreground: "6897bb" },
      { token: "variable", foreground: "ffc66d" },
    ],
    colors: {
      "editor.background": "#2b2b2b",
      "editor.lineHighlightBackground": "#323232",
      "editor.selectionBackground": "#214283",
      "editor.inactiveSelectionBackground": "#3c3f41",
      "editorCursor.foreground": "#a9b7c6",
      "editorIndentGuide.background1": "#3b3f41",
      "editorIndentGuide.activeBackground1": "#4e5254",
    },
  },
  "jetbrains-light": {
    base: "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "0033b3" },
      { token: "identifier", foreground: "1f2328" },
      { token: "string", foreground: LIGHT_JSON_STRING_FOREGROUND },
      { token: "string.sql", foreground: LIGHT_JSON_STRING_FOREGROUND },
      { token: "number", foreground: "1750eb" },
      { token: "variable", foreground: "871094" },
    ],
    colors: {
      "editor.background": "#fcfcfc",
      "editor.lineHighlightBackground": "#f2f5f9",
      "editor.selectionBackground": "#d7e7ff",
      "editor.inactiveSelectionBackground": "#edf2f7",
      "editorCursor.foreground": "#1f2328",
      "editorIndentGuide.background1": "#d9dee3",
      "editorIndentGuide.activeBackground1": "#b7bec7",
    },
  },
};

const SQL_ENTITY_KINDS = new Set<SchemaNodeKind>([
  "table",
  "view",
  "function",
  "procedure",
]);
const CYPHER_ENTITY_KINDS = new Set<SchemaNodeKind>([
  "label",
  "relationshipType",
]);
const MONGO_ENTITY_KINDS = new Set<SchemaNodeKind>(["collection", "field"]);

export function normalizeCompletionIdentifier(identifier: string): string {
  return identifier.replace(/^(?:"|'|`|\[)|(?:"|'|`|\])$/g, "");
}

export function getQualifiedCompletionParent(
  linePrefix: string,
): string | undefined {
  const match = linePrefix.match(
    /(?:"([^"]+)"|'([^']+)'|`([^`]+)`|\[([^\]]+)\]|([A-Za-z_][\w$]*))\.$/,
  );
  return match?.slice(1).find((value): value is string => value !== undefined);
}

export function filterSqlCompletionEntities(
  entities: CompletionEntity[],
  parentLabel?: string,
): CompletionEntity[] {
  if (parentLabel) {
    const normalizedParent =
      normalizeCompletionIdentifier(parentLabel).toLocaleLowerCase();
    return entities.filter(
      (entity) =>
        entity.kind === "column" &&
        entity.parentLabel?.toLocaleLowerCase() === normalizedParent,
    );
  }

  return entities.filter(
    (entity) => SQL_ENTITY_KINDS.has(entity.kind) || entity.kind === "column",
  );
}

export function filterCypherCompletionEntities(
  entities: CompletionEntity[],
  parentLabel?: string,
): CompletionEntity[] {
  if (parentLabel) {
    return entities.filter((entity) => entity.kind === "property");
  }

  return entities.filter(
    (entity) =>
      CYPHER_ENTITY_KINDS.has(entity.kind) || entity.kind === "property",
  );
}

function getMongoJsonCompletionMode(
  linePrefix: string,
): "collection" | "field" | "none" {
  if (/"collection"\s*:\s*"[^"]*$/.test(linePrefix)) {
    return "collection";
  }
  if (/(?:\{|,)\s*"[^"]*$/.test(linePrefix)) {
    return "field";
  }
  return "none";
}

export function configureMonaco(monaco: Monaco) {
  if (didInit) {
    logger.debug("monaco.configure.skipped");
    return;
  }

  didInit = true;
  logger.info("monaco.configure.start");

  monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
    validate: true,
    allowComments: false,
    trailingCommas: "error",
    schemaValidation: "error",
    comments: "error",
  });

  monaco.languages.register({ id: "cypher" });
  monaco.languages.setMonarchTokensProvider("cypher", {
    tokenizer: {
      root: [
        [
          /\b(MATCH|OPTIONAL|WHERE|RETURN|WITH|ORDER|BY|LIMIT|SKIP|CREATE|MERGE|DELETE|DETACH|SET|REMOVE|UNWIND|CALL|YIELD|AS|AND|OR|NOT|IN|DISTINCT|UNION)\b/,
          "keyword",
        ],
        [/\b(true|false|null)\b/, "constant.language"],
        [/\$[a-zA-Z_][\w]*/, "variable"],
        [/[a-zA-Z_][\w]*/, "identifier"],
        [/"([^"\\]|\\.)*$/, "string.invalid"],
        [/"/, { token: "string.quote", bracket: "@open", next: "@string" }],
        [/'([^'\\]|\\.)*$/, "string.invalid"],
        [/'/, { token: "string.quote", bracket: "@open", next: "@sstring" }],
        [/\d+(\.\d+)?/, "number"],
        [/[{}()[\]]/, "@brackets"],
        [/[,.]/, "delimiter"],
        [/[+\-*/=<>!:%]/, "operator"],
      ],
      string: [
        [/[^\\"]+/, "string"],
        [/\\./, "string.escape"],
        [/"/, { token: "string.quote", bracket: "@close", next: "@pop" }],
      ],
      sstring: [
        [/[^\\']+/, "string"],
        [/\\./, "string.escape"],
        [/'/, { token: "string.quote", bracket: "@close", next: "@pop" }],
      ],
    },
  });

  for (const [themeName, theme] of Object.entries(MONACO_THEMES)) {
    monaco.editor.defineTheme(themeName, theme);
  }

  // -------------------------------------------------------------------------
  // Completion providers
  // -------------------------------------------------------------------------

  function entityKindToMonacoKind(
    kind: SchemaNodeKind,
  ): languages.CompletionItemKind {
    switch (kind) {
      case "schema":
        return monaco.languages.CompletionItemKind.Module;
      case "table":
      case "collection":
        return monaco.languages.CompletionItemKind.Class;
      case "column":
      case "field":
      case "property":
        return monaco.languages.CompletionItemKind.Field;
      case "view":
        return monaco.languages.CompletionItemKind.Interface;
      case "function":
      case "procedure":
        return monaco.languages.CompletionItemKind.Function;
      case "label":
        return monaco.languages.CompletionItemKind.Enum;
      case "relationshipType":
        return monaco.languages.CompletionItemKind.EnumMember;
      default:
        return monaco.languages.CompletionItemKind.Value;
    }
  }

  monaco.languages.registerCompletionItemProvider("sql", {
    triggerCharacters: [" ", "."],
    provideCompletionItems(
      model: editor.ITextModel,
      position: Position,
    ): languages.CompletionList {
      // Kick off a background entity fetch if the cache is empty — do NOT
      // await it. Monaco cancels any async provider whose promise hasn't
      // resolved by the time the user types the next character, which would
      // silently discard all suggestions (including the static keyword list).
      // The pre-warm in QueryTabs ensures entities are ready well before the
      // first keystroke; ensureEntitiesLoaded() is a safety net for cold starts.
      void ensureEntitiesLoaded();

      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      const linePrefix = model
        .getLineContent(position.lineNumber)
        .slice(0, word.startColumn - 1);
      const parentLabel = getQualifiedCompletionParent(linePrefix);
      const entitySuggestions = filterSqlCompletionEntities(
        getCompletionEntities(),
        parentLabel,
      ).map((e) => ({
        label: e.label,
        kind: entityKindToMonacoKind(e.kind),
        detail: e.detail,
        insertText: e.label,
        range,
      }));

      if (parentLabel) {
        return { suggestions: entitySuggestions };
      }

      const suggestions: languages.CompletionItem[] = [
        ...SQL_KEYWORDS.map((kw) => ({
          label: kw,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: kw,
          range,
        })),
        ...entitySuggestions,
      ];

      return { suggestions };
    },
  });

  monaco.languages.registerCompletionItemProvider("json", {
    triggerCharacters: ['"', ".", ":"],
    provideCompletionItems(
      model: editor.ITextModel,
      position: Position,
    ): languages.CompletionList {
      void ensureEntitiesLoaded();

      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      const linePrefix = model
        .getLineContent(position.lineNumber)
        .slice(0, position.column - 1);
      const mode = getMongoJsonCompletionMode(linePrefix);
      if (mode === "none") {
        return { suggestions: [] };
      }

      const suggestions = getCompletionEntities()
        .filter((entity) => MONGO_ENTITY_KINDS.has(entity.kind))
        .filter((entity) =>
          mode === "collection"
            ? entity.kind === "collection"
            : entity.kind === "field",
        )
        .map((entity) => ({
          label: entity.label,
          kind: entityKindToMonacoKind(entity.kind),
          detail: entity.detail,
          insertText: entity.label,
          range,
        }));

      return { suggestions };
    },
  });

  monaco.languages.registerCompletionItemProvider("cypher", {
    triggerCharacters: [" ", "."],
    provideCompletionItems(
      model: editor.ITextModel,
      position: Position,
    ): languages.CompletionList {
      void ensureEntitiesLoaded();

      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      const linePrefix = model
        .getLineContent(position.lineNumber)
        .slice(0, word.startColumn - 1);
      const parentLabel = getQualifiedCompletionParent(linePrefix);
      const entitySuggestions = filterCypherCompletionEntities(
        getCompletionEntities(),
        parentLabel,
      ).map((e) => ({
        label: e.label,
        kind: entityKindToMonacoKind(e.kind),
        detail: e.detail,
        insertText: e.label,
        range,
      }));

      if (parentLabel) {
        return { suggestions: entitySuggestions };
      }

      const suggestions: languages.CompletionItem[] = [
        ...CYPHER_KEYWORDS.map((kw) => ({
          label: kw,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: kw,
          range,
        })),
        ...entitySuggestions,
      ];

      return { suggestions };
    },
  });
  logger.info("monaco.configure.success");
}
