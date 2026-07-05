import type { Monaco } from "@monaco-editor/react";
import type { editor, languages, Position } from "monaco-editor";

import {
  ensureEntitiesLoaded,
  getCompletionEntities,
  CYPHER_KEYWORDS,
  SQL_KEYWORDS,
  type CompletionEntity,
} from "./completions";
import { APP_COLOR_SCHEME_OPTIONS, APP_THEME_ATTRIBUTE } from "./appearance";
import { logger } from "./logger";
import type { EditorColorScheme, SchemaNodeKind } from "../types";

let didInit = false;

const MONACO_THEME_BASE: Record<EditorColorScheme, "vs" | "vs-dark"> = {
  "dbadger-dark": "vs-dark",
  "visual-studio-dark": "vs-dark",
  "visual-studio-light": "vs",
  "jetbrains-darcula": "vs-dark",
  "jetbrains-light": "vs",
};

const MONACO_COLOR_TOKENS = {
  background: "--db-editor-bg",
  lineHighlightBackground: "--db-editor-line-highlight-bg",
  selectionBackground: "--db-editor-selection-bg",
  inactiveSelectionBackground: "--db-editor-inactive-selection-bg",
  cursor: "--db-editor-cursor",
  indentGuide: "--db-editor-indent-guide",
  indentGuideActive: "--db-editor-indent-guide-active",
  keyword: "--db-editor-keyword",
  identifier: "--db-editor-identifier",
  string: "--db-editor-string",
  number: "--db-editor-number",
  variable: "--db-editor-variable",
} as const;

type MonacoColorToken = (typeof MONACO_COLOR_TOKENS)[keyof typeof MONACO_COLOR_TOKENS];
type MonacoTokenReader = (token: MonacoColorToken) => string;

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

function cssColorToMonacoRuleForeground(color: string) {
  const trimmed = color.trim();
  return trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
}

function readThemeToken(
  styles: CSSStyleDeclaration,
  token: MonacoColorToken,
  scheme: EditorColorScheme,
) {
  const value = styles.getPropertyValue(token).trim();
  if (!value) {
    throw new Error(`Missing Monaco theme token ${token} for ${scheme}`);
  }
  return value;
}

function withRootTheme<T>(scheme: EditorColorScheme, callback: () => T) {
  const root = document.documentElement;
  const previousTheme = root.getAttribute(APP_THEME_ATTRIBUTE);
  root.setAttribute(APP_THEME_ATTRIBUTE, scheme);

  try {
    return callback();
  } finally {
    if (previousTheme === null) {
      root.removeAttribute(APP_THEME_ATTRIBUTE);
    } else {
      root.setAttribute(APP_THEME_ATTRIBUTE, previousTheme);
    }
  }
}

function readMonacoThemeToken(scheme: EditorColorScheme): MonacoTokenReader {
  return (token) =>
    withRootTheme(scheme, () =>
      readThemeToken(getComputedStyle(document.documentElement), token, scheme),
    );
}

export function buildMonacoThemeData(
  scheme: EditorColorScheme,
  readToken: MonacoTokenReader = readMonacoThemeToken(scheme),
): editor.IStandaloneThemeData {
  return {
    base: MONACO_THEME_BASE[scheme],
    inherit: true,
    rules: [
      {
        token: "keyword",
        foreground: cssColorToMonacoRuleForeground(
          readToken(MONACO_COLOR_TOKENS.keyword),
        ),
      },
      {
        token: "identifier",
        foreground: cssColorToMonacoRuleForeground(
          readToken(MONACO_COLOR_TOKENS.identifier),
        ),
      },
      {
        token: "string",
        foreground: cssColorToMonacoRuleForeground(
          readToken(MONACO_COLOR_TOKENS.string),
        ),
      },
      {
        token: "string.sql",
        foreground: cssColorToMonacoRuleForeground(
          readToken(MONACO_COLOR_TOKENS.string),
        ),
      },
      {
        token: "number",
        foreground: cssColorToMonacoRuleForeground(
          readToken(MONACO_COLOR_TOKENS.number),
        ),
      },
      {
        token: "variable",
        foreground: cssColorToMonacoRuleForeground(
          readToken(MONACO_COLOR_TOKENS.variable),
        ),
      },
    ],
    colors: {
      "editor.background": readToken(MONACO_COLOR_TOKENS.background),
      "editor.lineHighlightBackground": readToken(
        MONACO_COLOR_TOKENS.lineHighlightBackground,
      ),
      "editor.selectionBackground": readToken(
        MONACO_COLOR_TOKENS.selectionBackground,
      ),
      "editor.inactiveSelectionBackground": readToken(
        MONACO_COLOR_TOKENS.inactiveSelectionBackground,
      ),
      "editorCursor.foreground": readToken(MONACO_COLOR_TOKENS.cursor),
      "editorIndentGuide.background1": readToken(
        MONACO_COLOR_TOKENS.indentGuide,
      ),
      "editorIndentGuide.activeBackground1": readToken(
        MONACO_COLOR_TOKENS.indentGuideActive,
      ),
    },
  };
}

function getMonacoThemes() {
  return APP_COLOR_SCHEME_OPTIONS.map((option) => [
    option.value,
    buildMonacoThemeData(option.value),
  ] as const);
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

  for (const [themeName, theme] of getMonacoThemes()) {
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
