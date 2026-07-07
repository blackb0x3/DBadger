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
const SQL_ALIAS_STOP_KEYWORDS = new Set([
  "CROSS",
  "EXCEPT",
  "FETCH",
  "FULL",
  "GROUP",
  "HAVING",
  "INNER",
  "INTERSECT",
  "JOIN",
  "LEFT",
  "LIMIT",
  "NATURAL",
  "OFFSET",
  "ON",
  "ORDER",
  "OUTER",
  "RIGHT",
  "UNION",
  "WHERE",
]);

type CompletionSuggestionLabel =
  | string
  | {
      label: string;
      detail?: string;
      description?: string;
    };

type SqlTokenKind = "identifier" | "keyword" | "punctuation";

interface SqlToken {
  kind: SqlTokenKind;
  value: string;
  upperValue: string;
  depth: number;
}

interface SqlSourceReference {
  sourceParts: string[];
}

interface SqlCteReference {
  name: string;
  columns: string[];
}

export interface SqlCompletionContext {
  parentLabel?: string;
  parentIsKeyword?: boolean;
  sourceParts?: string[];
  syntheticColumns?: CompletionEntity[];
}

export function buildCompletionSuggestionLabel(
  entity: CompletionEntity,
): CompletionSuggestionLabel {
  if (!entity.qualifier) {
    return entity.label;
  }

  return {
    label: entity.label,
    description: entity.qualifier,
  };
}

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

function isSqlIdentifierToken(token: SqlToken | undefined): token is SqlToken {
  return token?.kind === "identifier" || token?.kind === "keyword";
}

function isSqlPunctuation(
  token: SqlToken | undefined,
  value: string,
): token is SqlToken {
  return token?.kind === "punctuation" && token.value === value;
}

function normalizeSqlIdentifier(identifier: string): string {
  return normalizeCompletionIdentifier(identifier).toLocaleLowerCase();
}

function tokenizeSqlPrefix(sql: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  let index = 0;
  let depth = 0;

  while (index < sql.length) {
    const char = sql[index];
    if (char === undefined) {
      break;
    }
    const next = sql[index + 1];

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    if (char === "-" && next === "-") {
      index += 2;
      while (index < sql.length && sql[index] !== "\n") {
        index += 1;
      }
      continue;
    }

    if (char === "/" && next === "*") {
      index += 2;
      while (
        index < sql.length - 1 &&
        !(sql[index] === "*" && sql[index + 1] === "/")
      ) {
        index += 1;
      }
      index = Math.min(sql.length, index + 2);
      continue;
    }

    if (char === "'") {
      index += 1;
      while (index < sql.length) {
        if (sql[index] === "'" && sql[index + 1] === "'") {
          index += 2;
          continue;
        }
        if (sql[index] === "'") {
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }

    if (char === '"' || char === "`" || char === "[") {
      const close = char === "[" ? "]" : char;
      let value = "";
      index += 1;
      while (index < sql.length) {
        if (sql[index] === close) {
          index += 1;
          break;
        }
        value += sql[index];
        index += 1;
      }
      tokens.push({
        kind: "identifier",
        value,
        upperValue: value.toLocaleUpperCase(),
        depth,
      });
      continue;
    }

    if (char === "(") {
      tokens.push({
        kind: "punctuation",
        value: char,
        upperValue: char,
        depth,
      });
      depth += 1;
      index += 1;
      continue;
    }

    if (char === ")") {
      depth = Math.max(0, depth - 1);
      tokens.push({
        kind: "punctuation",
        value: char,
        upperValue: char,
        depth,
      });
      index += 1;
      continue;
    }

    if (char === "." || char === "," || char === "*") {
      tokens.push({
        kind: "punctuation",
        value: char,
        upperValue: char,
        depth,
      });
      index += 1;
      continue;
    }

    if (/[A-Za-z_]/.test(char)) {
      let value = char;
      index += 1;
      while (index < sql.length) {
        const wordChar = sql[index];
        if (wordChar === undefined || !/[\w$]/.test(wordChar)) {
          break;
        }
        value += wordChar;
        index += 1;
      }
      const upperValue = value.toLocaleUpperCase();
      tokens.push({
        kind: SQL_KEYWORDS.includes(upperValue) ? "keyword" : "identifier",
        value,
        upperValue,
        depth,
      });
      continue;
    }

    index += 1;
  }

  return tokens;
}

function readMultipartIdentifier(
  tokens: SqlToken[],
  startIndex: number,
): { parts: string[]; nextIndex: number } | undefined {
  const first = tokens[startIndex];
  if (!isSqlIdentifierToken(first)) {
    return undefined;
  }

  const parts = [first.value];
  let index = startIndex + 1;
  while (isSqlPunctuation(tokens[index], ".")) {
    const nextToken = tokens[index + 1];
    if (!isSqlIdentifierToken(nextToken)) {
      break;
    }
    parts.push(nextToken.value);
    index += 2;
  }

  return { parts, nextIndex: index };
}

function readSourceReferenceAt(
  tokens: SqlToken[],
  startIndex: number,
): { sourceParts: string[]; alias?: string; nextIndex: number } | undefined {
  if (isSqlPunctuation(tokens[startIndex], "(")) {
    return undefined;
  }

  const source = readMultipartIdentifier(tokens, startIndex);
  if (!source) {
    return undefined;
  }

  let index = source.nextIndex;
  let alias: string | undefined;

  if (tokens[index]?.upperValue === "AS") {
    index += 1;
  }

  const aliasToken = tokens[index];
  if (
    isSqlIdentifierToken(aliasToken) &&
    !SQL_ALIAS_STOP_KEYWORDS.has(aliasToken.upperValue)
  ) {
    alias = aliasToken.value;
    index += 1;
  }

  return {
    sourceParts: source.parts,
    alias,
    nextIndex: index,
  };
}

function parseSqlSourceReferences(
  tokens: SqlToken[],
): Map<string, SqlSourceReference> {
  const references = new Map<string, SqlSourceReference>();

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token) {
      continue;
    }
    if (
      token.depth !== 0 ||
      (token.upperValue !== "FROM" && token.upperValue !== "JOIN")
    ) {
      continue;
    }

    let sourceIndex = index + 1;
    while (sourceIndex < tokens.length) {
      const source = readSourceReferenceAt(tokens, sourceIndex);
      if (!source) {
        break;
      }

      const sourceName = source.sourceParts[source.sourceParts.length - 1];
      if (!sourceName) {
        break;
      }
      references.set(normalizeSqlIdentifier(sourceName), {
        sourceParts: source.sourceParts,
      });
      if (source.alias) {
        references.set(normalizeSqlIdentifier(source.alias), {
          sourceParts: source.sourceParts,
        });
      }

      if (
        token.upperValue === "JOIN" ||
        !isSqlPunctuation(tokens[source.nextIndex], ",")
      ) {
        break;
      }
      sourceIndex = source.nextIndex + 1;
    }
  }

  return references;
}

function findMatchingCloseParen(tokens: SqlToken[], openIndex: number): number {
  const openDepth = tokens[openIndex]?.depth;
  if (!isSqlPunctuation(tokens[openIndex], "(")) {
    return -1;
  }

  for (let index = openIndex + 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (isSqlPunctuation(token, ")") && token.depth === openDepth) {
      return index;
    }
  }

  return -1;
}

function readExplicitCteColumns(
  tokens: SqlToken[],
  openIndex: number,
): { columns: string[]; nextIndex: number } | undefined {
  const closeIndex = findMatchingCloseParen(tokens, openIndex);
  if (closeIndex === -1) {
    return undefined;
  }
  const openToken = tokens[openIndex];
  if (!openToken) {
    return undefined;
  }

  const columns = tokens
    .slice(openIndex + 1, closeIndex)
    .filter((token) => token.depth === openToken.depth + 1)
    .filter(isSqlIdentifierToken)
    .map((token) => token.value);

  return { columns, nextIndex: closeIndex + 1 };
}

function splitTopLevelSelectItems(tokens: SqlToken[], itemDepth: number): SqlToken[][] {
  const items: SqlToken[][] = [];
  let current: SqlToken[] = [];

  for (const token of tokens) {
    if (isSqlPunctuation(token, ",") && token.depth === itemDepth) {
      if (current.length > 0) {
        items.push(current);
      }
      current = [];
      continue;
    }
    current.push(token);
  }

  if (current.length > 0) {
    items.push(current);
  }

  return items;
}

function inferColumnLabelFromSelectItem(item: SqlToken[]): string | undefined {
  if (item.some((token) => isSqlPunctuation(token, "*"))) {
    return undefined;
  }

  const asIndex = item.findIndex((token) => token.upperValue === "AS");
  const aliasToken = item[asIndex + 1];
  if (asIndex >= 0 && isSqlIdentifierToken(aliasToken)) {
    return aliasToken.value;
  }

  const identifierEntries = item
    .map((token, index) => ({ token, index }))
    .filter(({ token }) => isSqlIdentifierToken(token));
  const lastIdentifier = identifierEntries[identifierEntries.length - 1];
  if (!lastIdentifier) {
    return undefined;
  }

  if (
    identifierEntries.length > 1 &&
    !isSqlPunctuation(item[lastIdentifier.index - 1], ".")
  ) {
    return lastIdentifier.token.value;
  }

  const source = readMultipartIdentifier(item, 0);
  if (source && source.nextIndex === item.length) {
    return source.parts[source.parts.length - 1];
  }

  return undefined;
}

function inferCteColumnsFromBody(tokens: SqlToken[]): string[] {
  const selectIndex = tokens.findIndex(
    (token) => token.upperValue === "SELECT",
  );
  if (selectIndex === -1) {
    return [];
  }

  const selectToken = tokens[selectIndex];
  if (!selectToken) {
    return [];
  }
  const selectDepth = selectToken.depth;
  const fromIndex = tokens.findIndex(
    (token, index) =>
      index > selectIndex &&
      token.depth === selectDepth &&
      token.upperValue === "FROM",
  );
  if (fromIndex === -1) {
    return [];
  }

  const selectItems = splitTopLevelSelectItems(
    tokens.slice(selectIndex + 1, fromIndex),
    selectDepth,
  );

  return selectItems.flatMap((item) => {
    const label = inferColumnLabelFromSelectItem(item);
    return label ? [label] : [];
  });
}

function parseSqlCtes(tokens: SqlToken[]): Map<string, SqlCteReference> {
  const ctes = new Map<string, SqlCteReference>();
  const withIndex = tokens.findIndex(
    (token) => token.depth === 0 && token.upperValue === "WITH",
  );
  if (withIndex === -1) {
    return ctes;
  }

  let index = withIndex + 1;
  while (index < tokens.length && tokens[index]?.depth === 0) {
    const nameToken = tokens[index];
    if (!isSqlIdentifierToken(nameToken)) {
      break;
    }

    const name = nameToken.value;
    index += 1;
    let explicitColumns: string[] | undefined;
    if (isSqlPunctuation(tokens[index], "(")) {
      const columns = readExplicitCteColumns(tokens, index);
      if (!columns) {
        break;
      }
      explicitColumns = columns.columns;
      index = columns.nextIndex;
    }

    if (
      tokens[index]?.upperValue !== "AS" ||
      !isSqlPunctuation(tokens[index + 1], "(")
    ) {
      break;
    }

    const bodyOpenIndex = index + 1;
    const bodyCloseIndex = findMatchingCloseParen(tokens, bodyOpenIndex);
    if (bodyCloseIndex === -1) {
      break;
    }

    const bodyTokens = tokens.slice(bodyOpenIndex + 1, bodyCloseIndex);
    const columns = explicitColumns ?? inferCteColumnsFromBody(bodyTokens);
    ctes.set(normalizeSqlIdentifier(name), { name, columns });
    index = bodyCloseIndex + 1;

    if (!isSqlPunctuation(tokens[index], ",")) {
      break;
    }
    index += 1;
  }

  return ctes;
}

function cteColumnsToCompletionEntities(cte: SqlCteReference): CompletionEntity[] {
  return cte.columns.map((column) => ({
    label: column,
    kind: "column",
    detail: "Column",
    path: [cte.name, column],
    parentLabel: cte.name,
    qualifier: cte.name,
  }));
}

function findTrailingDotParentToken(tokens: SqlToken[]): SqlToken | undefined {
  for (let index = tokens.length - 1; index > 0; index -= 1) {
    if (isSqlPunctuation(tokens[index], ".")) {
      return tokens[index - 1];
    }
  }

  return undefined;
}

export function getSqlCompletionContext(
  sqlPrefix: string,
  sqlDocument = sqlPrefix,
): SqlCompletionContext {
  const parentLabel = getQualifiedCompletionParent(sqlPrefix);
  if (!parentLabel) {
    return {};
  }

  const prefixTokens = tokenizeSqlPrefix(sqlPrefix);
  const documentTokens = tokenizeSqlPrefix(sqlDocument);
  const parentToken = findTrailingDotParentToken(prefixTokens);
  const ctes = parseSqlCtes(documentTokens);
  const sourceReferences = parseSqlSourceReferences(documentTokens);
  const normalizedParent = normalizeSqlIdentifier(parentLabel);
  const sourceReference = sourceReferences.get(normalizedParent);
  const sourceName =
    sourceReference?.sourceParts[sourceReference.sourceParts.length - 1] ?? parentLabel;
  const cte = ctes.get(normalizeSqlIdentifier(sourceName));

  return {
    parentLabel,
    parentIsKeyword: parentToken?.kind === "keyword",
    sourceParts: sourceReference?.sourceParts,
    syntheticColumns: cte ? cteColumnsToCompletionEntities(cte) : undefined,
  };
}

function columnMatchesSourceParts(
  entity: CompletionEntity,
  sourceParts: string[],
): boolean {
  if (entity.kind !== "column") {
    return false;
  }

  const normalizedSourceParts = sourceParts.map(normalizeSqlIdentifier);
  const normalizedSourceName =
    normalizedSourceParts[normalizedSourceParts.length - 1];
  if (!normalizedSourceName) {
    return false;
  }
  const normalizedParent = normalizeSqlIdentifier(
    entity.parentLabel ?? entity.path[entity.path.length - 2] ?? "",
  );
  if (normalizedParent !== normalizedSourceName) {
    return false;
  }

  const ownerParts = entity.path.slice(0, -1).map(normalizeSqlIdentifier);
  if (normalizedSourceParts.length > ownerParts.length) {
    return false;
  }

  return normalizedSourceParts.every(
    (part, index) => {
      const ownerPart =
        ownerParts[ownerParts.length - normalizedSourceParts.length + index];
      return part === ownerPart;
    },
  );
}

export function filterSqlCompletionEntities(
  entities: CompletionEntity[],
  context?: string | SqlCompletionContext,
): CompletionEntity[] {
  const parentLabel =
    typeof context === "string" ? context : context?.parentLabel;
  if (parentLabel) {
    if (typeof context !== "string" && context?.syntheticColumns) {
      return context.syntheticColumns;
    }

    const sourceParts =
      typeof context !== "string" && context?.sourceParts
        ? context.sourceParts
        : [parentLabel];
    const qualifiedColumns = entities.filter(
      (entity) =>
        entity.kind === "column" && columnMatchesSourceParts(entity, sourceParts),
    );
    if (qualifiedColumns.length > 0 || typeof context === "string") {
      return qualifiedColumns;
    }

    if (context?.parentIsKeyword) {
      return [];
    }

    return entities.filter((entity) => entity.kind === "column");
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
      const sqlPrefix = model.getValueInRange({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: position.lineNumber,
        endColumn: word.startColumn,
      });
      const sqlCompletionContext = getSqlCompletionContext(
        sqlPrefix,
        model.getValue(),
      );
      const parentLabel = sqlCompletionContext.parentLabel;
      const entitySuggestions = filterSqlCompletionEntities(
        getCompletionEntities(),
        sqlCompletionContext,
      ).map((e) => ({
        label: buildCompletionSuggestionLabel(e),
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
          label: buildCompletionSuggestionLabel(entity),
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
        label: buildCompletionSuggestionLabel(e),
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
