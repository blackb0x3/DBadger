import { join } from "@tauri-apps/api/path";
import { exists, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";

import type {
  DatabaseKind,
  JsonValue,
  QueryParameterValue,
  QueryParameters,
  StoredVariable,
  StoredVariableScope,
  StoredVariableType,
} from "../types";

export const PROJECT_VARIABLES_FILE_NAME = ".dbadgervars";
export const VARIABLE_SCOPES: StoredVariableScope[] = [
  "session",
  "tab",
  "project",
  "app",
];
export const STORED_VARIABLE_TYPES: StoredVariableType[] = [
  "null",
  "boolean",
  "integer",
  "float",
  "string",
  "json",
];

const VARIABLE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_SAFE_SQL_INTEGER = Number.MAX_SAFE_INTEGER;
const MIN_SAFE_SQL_INTEGER = Number.MIN_SAFE_INTEGER;

interface ProjectVariablesFile {
  version: 1;
  variables: StoredVariable[];
}

export interface VariableInput {
  id?: string;
  name: string;
  scope: StoredVariableScope;
  type: StoredVariableType;
  isSecret: boolean;
  value: JsonValue;
  keychainRef?: string;
  description?: string;
  updatedAt?: string;
}

export interface DetectedParameter {
  name: string;
  mode: "named" | "positional";
  ordinal?: number;
}

export interface ActiveVariableStatus {
  parameter: DetectedParameter;
  variable?: StoredVariable;
  source?: StoredVariableScope;
  missing: boolean;
  secretMissing?: boolean;
}

export interface ResolveQueryVariablesOptions {
  query: string;
  databaseKind: DatabaseKind;
  appVariables: StoredVariable[];
  projectVariables: StoredVariable[];
  tabVariables: StoredVariable[];
  sessionVariables: StoredVariable[];
  getSecretValue?: (keychainRef: string) => Promise<string>;
}

export interface ResolveQueryVariablesResult {
  query: string;
  parameters?: QueryParameters;
  detected: DetectedParameter[];
  missing: ActiveVariableStatus[];
  parameterCount: number;
  secretCount: number;
}

export function isValidVariableName(name: string) {
  return VARIABLE_NAME_PATTERN.test(name);
}

export function createVariableId() {
  return crypto.randomUUID();
}

export function createVariableKeychainRef(variable: Pick<StoredVariable, "id" | "scope">) {
  return `dbadger.variable.${variable.scope}.${variable.id}`;
}

export function defaultValueForVariableType(type: StoredVariableType): JsonValue {
  switch (type) {
    case "null":
      return null;
    case "boolean":
      return false;
    case "integer":
    case "float":
      return 0;
    case "json":
      return {};
    case "string":
      return "";
  }
}

export function parseVariableEditorValue(
  type: StoredVariableType,
  input: string,
): JsonValue {
  switch (type) {
    case "null":
      return null;
    case "boolean": {
      const normalized = input.trim().toLowerCase();
      if (normalized === "true") {
        return true;
      }
      if (normalized === "false") {
        return false;
      }
      throw new Error("Enter true or false.");
    }
    case "integer": {
      const parsed = Number(input.trim());
      if (!Number.isInteger(parsed)) {
        throw new Error("Enter a whole number.");
      }
      assertIntegerSafe(parsed);
      return parsed;
    }
    case "float": {
      const parsed = Number(input.trim());
      if (!Number.isFinite(parsed)) {
        throw new Error("Enter a finite number.");
      }
      return parsed;
    }
    case "json": {
      const parsed = JSON.parse(input);
      if (!isJsonValue(parsed)) {
        throw new Error("JSON values cannot contain unsupported values.");
      }
      return parsed;
    }
    case "string":
      return input;
  }
}

export function formatVariableEditorValue(variable: StoredVariable): string {
  if (variable.isSecret) {
    return "";
  }

  if (variable.type === "json") {
    return JSON.stringify(variable.value, null, 2);
  }

  if (variable.type === "null") {
    return "";
  }

  return String(variable.value);
}

export function makeStoredVariable(input: VariableInput): StoredVariable {
  const name = input.name.trim();
  if (!isValidVariableName(name)) {
    throw new Error("Variable names must start with a letter or underscore and contain only letters, numbers, or underscores.");
  }

  const value = normalizeVariableValue(input.type, input.value);
  const base = {
    id: input.id ?? createVariableId(),
    name,
    scope: input.scope,
    type: input.type,
    isSecret: input.isSecret,
    updatedAt: input.updatedAt ?? new Date().toISOString(),
    ...(input.description?.trim()
      ? { description: input.description.trim() }
      : {}),
  };

  if (input.isSecret) {
    const keychainRef =
      input.keychainRef ??
      createVariableKeychainRef({
        id: base.id,
        scope: input.scope,
      });
    return {
      ...base,
      isSecret: true,
      keychainRef,
    };
  }

  return {
    ...base,
    isSecret: false,
    value,
  };
}

export function normalizeVariables(value: unknown, scope?: StoredVariableScope) {
  if (!Array.isArray(value)) {
    return [];
  }

  const byName = new Map<string, StoredVariable>();
  for (const entry of value) {
    const normalized = normalizeStoredVariable(entry, scope);
    if (!normalized) {
      continue;
    }
    byName.set(normalized.name, normalized);
  }

  return Array.from(byName.values());
}

export function normalizeStoredVariable(
  value: unknown,
  forcedScope?: StoredVariableScope,
): StoredVariable | null {
  if (!isRecord(value)) {
    return null;
  }

  const scope = forcedScope ?? normalizeScope(value.scope);
  const type = normalizeVariableType(value.type);
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const id = typeof value.id === "string" && value.id.length > 0
    ? value.id
    : createVariableId();

  if (!scope || !type || !isValidVariableName(name)) {
    return null;
  }

  const isSecret = value.isSecret === true;
  const updatedAt =
    typeof value.updatedAt === "string" && !Number.isNaN(Date.parse(value.updatedAt))
      ? value.updatedAt
      : new Date().toISOString();
  const description =
    typeof value.description === "string" && value.description.trim().length > 0
      ? value.description.trim()
      : undefined;

  if (isSecret) {
    const keychainRef =
      typeof value.keychainRef === "string" && value.keychainRef.length > 0
        ? value.keychainRef
        : createVariableKeychainRef({ id, scope });
    return {
      id,
      name,
      scope,
      type,
      isSecret: true,
      keychainRef,
      updatedAt,
      ...(description ? { description } : {}),
    };
  }

  try {
    return {
      id,
      name,
      scope,
      type,
      isSecret: false,
      value: normalizeVariableValue(type, value.value),
      updatedAt,
      ...(description ? { description } : {}),
    };
  } catch {
    return null;
  }
}

export async function loadProjectVariables(
  projectRootPath: string | undefined,
): Promise<StoredVariable[]> {
  if (!projectRootPath) {
    return [];
  }

  const path = await getProjectVariablesPath(projectRootPath);
  if (!(await exists(path))) {
    return [];
  }

  const raw = await readTextFile(path);
  const parsed = JSON.parse(raw) as unknown;
  return parseProjectVariablesFile(parsed);
}

export async function saveProjectVariables(
  projectRootPath: string,
  variables: StoredVariable[],
) {
  const path = await getProjectVariablesPath(projectRootPath);
  const payload: ProjectVariablesFile = {
    version: 1,
    variables: normalizeVariables(variables, "project"),
  };
  await writeTextFile(path, JSON.stringify(payload, null, 2));
}

export async function getProjectVariablesPath(projectRootPath: string) {
  return join(projectRootPath, PROJECT_VARIABLES_FILE_NAME);
}

export function parseProjectVariablesFile(value: unknown): StoredVariable[] {
  if (!isRecord(value)) {
    return [];
  }

  return normalizeVariables(value.variables, "project");
}

export function detectQueryParameters(
  query: string,
  databaseKind: DatabaseKind,
): DetectedParameter[] {
  return getParameterDialect(databaseKind).detect(query);
}

export function resolveActiveVariables(args: Omit<ResolveQueryVariablesOptions, "getSecretValue">): ActiveVariableStatus[] {
  const detected = detectQueryParameters(args.query, args.databaseKind);
  const resolved = resolveVariablesByPrecedence(args);

  return detected.map((parameter) => {
    const match = resolved.get(parameter.name);
    return {
      parameter,
      variable: match?.variable,
      source: match?.scope,
      missing: !match,
    };
  });
}

export async function resolveQueryVariables(
  args: ResolveQueryVariablesOptions,
): Promise<ResolveQueryVariablesResult> {
  const dialect = getParameterDialect(args.databaseKind);
  const detected = dialect.detect(args.query);
  if (detected.length === 0) {
    return {
      query: args.query,
      detected,
      missing: [],
      parameterCount: 0,
      secretCount: 0,
    };
  }

  const resolved = resolveVariablesByPrecedence(args);
  const missing: ActiveVariableStatus[] = [];
  const positional: QueryParameterValue[] = [];
  const named: Record<string, QueryParameterValue> = {};
  let secretCount = 0;

  for (const parameter of detected) {
    const match = resolved.get(parameter.name);
    if (!match) {
      missing.push({ parameter, missing: true });
      continue;
    }

    try {
      const parameterValue = await variableToQueryParameterValue(
        match.variable,
        args.getSecretValue,
      );
      if (match.variable.isSecret) {
        secretCount += 1;
      }

      if (parameter.mode === "positional") {
        positional.push(parameterValue);
      } else {
        named[parameter.name] = parameterValue;
      }
    } catch {
      missing.push({
        parameter,
        variable: match.variable,
        source: match.scope,
        missing: true,
        secretMissing: match.variable.isSecret,
      });
    }
  }

  if (missing.length > 0) {
    return {
      query: args.query,
      detected,
      missing,
      parameterCount: 0,
      secretCount,
    };
  }

  const hasPositional = positional.length > 0;
  const hasNamed = Object.keys(named).length > 0;
  if (hasPositional && hasNamed) {
    throw new Error("Query parameters must be either positional or named, not both.");
  }

  const parameters = hasPositional
    ? { positional }
    : hasNamed
      ? { named }
      : undefined;

  return {
    query: dialect.rewrite?.(args.query, detected) ?? args.query,
    parameters,
    detected,
    missing: [],
    parameterCount: detected.length,
    secretCount,
  };
}

export function redactVariablesForLog(variables: StoredVariable[]) {
  return {
    variableCount: variables.length,
    secretCount: variables.filter((variable) => variable.isSecret).length,
  };
}

function resolveVariablesByPrecedence(args: {
  appVariables: StoredVariable[];
  projectVariables: StoredVariable[];
  tabVariables: StoredVariable[];
  sessionVariables: StoredVariable[];
}) {
  const resolved = new Map<string, { variable: StoredVariable; scope: StoredVariableScope }>();
  const scopes: Array<[StoredVariableScope, StoredVariable[]]> = [
    ["app", args.appVariables],
    ["project", args.projectVariables],
    ["tab", args.tabVariables],
    ["session", args.sessionVariables],
  ];

  for (const [scope, variables] of scopes) {
    for (const variable of variables) {
      if (variable.scope !== scope) {
        continue;
      }
      resolved.set(variable.name, { variable, scope });
    }
  }

  return resolved;
}

async function variableToQueryParameterValue(
  variable: StoredVariable,
  getSecretValue?: (keychainRef: string) => Promise<string>,
): Promise<QueryParameterValue> {
  const value = variable.isSecret
    ? parseVariableEditorValue(
        variable.type,
        await readSecretValue(variable.keychainRef, getSecretValue),
      )
    : variable.value;

  return queryParameterValueFromTypedValue(variable.type, value);
}

function queryParameterValueFromTypedValue(
  type: StoredVariableType,
  value: JsonValue,
): QueryParameterValue {
  switch (type) {
    case "null":
      return { type: "null" };
    case "boolean":
      if (typeof value !== "boolean") {
        throw new Error("Boolean variable value is invalid.");
      }
      return { type: "boolean", value };
    case "integer":
      if (typeof value !== "number" || !Number.isInteger(value)) {
        throw new Error("Integer variable value is invalid.");
      }
      assertIntegerSafe(value);
      return { type: "integer", value };
    case "float":
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error("Float variable value is invalid.");
      }
      return { type: "float", value };
    case "string":
      if (typeof value !== "string") {
        throw new Error("String variable value is invalid.");
      }
      return { type: "string", value };
    case "json":
      if (!isJsonValue(value)) {
        throw new Error("JSON variable value is invalid.");
      }
      return { type: "json", value };
  }
}

async function readSecretValue(
  keychainRef: string,
  getSecretValue?: (keychainRef: string) => Promise<string>,
) {
  if (!getSecretValue) {
    throw new Error("Secret storage is unavailable.");
  }

  return getSecretValue(keychainRef);
}

interface ParameterDialect {
  detect: (query: string) => DetectedParameter[];
  rewrite?: (query: string, parameters: DetectedParameter[]) => string;
}

type AzureSqlToken =
  | { kind: "word"; value: string; upperValue: string; start: number; end: number }
  | { kind: "param"; name: string; start: number; end: number }
  | { kind: "comma" | "semicolon" | "openParen" | "closeParen"; start: number; end: number };

interface NamedSqlParameterOccurrence {
  kind: "named" | "legacyPositional";
  name: string;
  start: number;
  end: number;
}

const PARAMETER_DIALECTS: Record<DatabaseKind, ParameterDialect> = {
  postgresql: {
    detect: detectPostgreSqlParameters,
    rewrite: rewritePostgreSqlParameters,
  },
  mysql: {
    detect: detectMySqlParameters,
    rewrite: rewriteMySqlParameters,
  },
  sqlite: {
    detect: detectSqliteParameters,
    rewrite: rewriteSqliteParameters,
  },
  azuresql: {
    detect: detectAzureSqlParameters,
    rewrite: rewriteAzureSqlParameters,
  },
  mongodb: {
    detect: detectMongoParameters,
  },
  neo4j: {
    detect: detectNeo4jParameters,
  },
};

const AZURE_SQL_STATEMENT_STARTERS = new Set([
  "ALTER",
  "BEGIN",
  "CREATE",
  "DELETE",
  "DROP",
  "EXEC",
  "EXECUTE",
  "IF",
  "INSERT",
  "MERGE",
  "SELECT",
  "SET",
  "TRUNCATE",
  "UPDATE",
  "WITH",
]);

function getParameterDialect(databaseKind: DatabaseKind): ParameterDialect {
  return PARAMETER_DIALECTS[databaseKind];
}

function normalizeVariableValue(
  type: StoredVariableType,
  value: unknown,
): JsonValue {
  switch (type) {
    case "null":
      return null;
    case "boolean":
      if (typeof value !== "boolean") {
        throw new Error("Boolean variable value is invalid.");
      }
      return value;
    case "integer":
      if (typeof value !== "number" || !Number.isInteger(value)) {
        throw new Error("Integer variable value is invalid.");
      }
      assertIntegerSafe(value);
      return value;
    case "float":
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error("Float variable value is invalid.");
      }
      return value;
    case "string":
      if (typeof value !== "string") {
        throw new Error("String variable value is invalid.");
      }
      return value;
    case "json":
      if (!isJsonValue(value)) {
        throw new Error("JSON variable value is invalid.");
      }
      return value;
  }
}

function detectPostgreSqlParameters(query: string): DetectedParameter[] {
  return detectNamedSqlParameters(query);
}

function rewritePostgreSqlParameters(
  query: string,
  parameters: DetectedParameter[],
): string {
  return rewriteNamedSqlParameters(query, parameters, (index) => `$${index}`);
}

function detectMySqlParameters(query: string): DetectedParameter[] {
  return scanNamedSqlParameterOccurrences(query)
    .filter((occurrence) => occurrence.kind === "named")
    .map((occurrence, index) => ({
      name: occurrence.name,
      mode: "positional",
      ordinal: index + 1,
    }));
}

function rewriteMySqlParameters(
  query: string,
  parameters: DetectedParameter[],
): string {
  if (parameters.length === 0) {
    return query;
  }

  const occurrences = scanNamedSqlParameterOccurrences(query);
  let rewritten = "";
  let lastIndex = 0;

  for (const occurrence of occurrences) {
    if (occurrence.kind !== "named") {
      continue;
    }

    rewritten += query.slice(lastIndex, occurrence.start);
    rewritten += "?";
    lastIndex = occurrence.end;
  }

  return rewritten + query.slice(lastIndex);
}

function detectSqliteParameters(query: string): DetectedParameter[] {
  return detectNamedSqlParameters(query);
}

function rewriteSqliteParameters(
  query: string,
  parameters: DetectedParameter[],
): string {
  return rewriteNamedSqlParameters(query, parameters, (index) => `?${index}`);
}

function detectNamedSqlParameters(query: string): DetectedParameter[] {
  const occurrences = scanNamedSqlParameterOccurrences(query);
  const seen = new Set<string>();
  const parameters: DetectedParameter[] = [];

  for (const occurrence of occurrences) {
    if (seen.has(occurrence.name)) {
      continue;
    }

    seen.add(occurrence.name);
    parameters.push({
      name: occurrence.name,
      mode: "positional",
      ordinal: parameters.length + 1,
    });
  }

  return parameters;
}

function rewriteNamedSqlParameters(
  query: string,
  parameters: DetectedParameter[],
  placeholderForOrdinal: (ordinal: number) => string,
): string {
  if (parameters.length === 0) {
    return query;
  }

  const driverNames = new Map(
    parameters.map((parameter, index) => [
      parameter.name,
      placeholderForOrdinal(index + 1),
    ]),
  );
  const occurrences = scanNamedSqlParameterOccurrences(query);
  let rewritten = "";
  let lastIndex = 0;

  for (const occurrence of occurrences) {
    if (occurrence.kind !== "named") {
      continue;
    }

    const driverName = driverNames.get(occurrence.name);
    if (!driverName) {
      continue;
    }

    rewritten += query.slice(lastIndex, occurrence.start);
    rewritten += driverName;
    lastIndex = occurrence.end;
  }

  return rewritten + query.slice(lastIndex);
}

function scanNamedSqlParameterOccurrences(query: string): NamedSqlParameterOccurrence[] {
  const occurrences: NamedSqlParameterOccurrence[] = [];
  let state:
    | "normal"
    | "single"
    | "double"
    | "backtick"
    | "bracket"
    | "lineComment"
    | "blockComment"
    | "dollarQuoted" = "normal";
  let dollarQuoteTag = "";
  let legacyPositionalCount = 0;

  for (let index = 0; index < query.length; index += 1) {
    const char = query[index];
    const next = query[index + 1];

    if (state === "lineComment") {
      if (char === "\n") {
        state = "normal";
      }
      continue;
    }

    if (state === "blockComment") {
      if (char === "*" && next === "/") {
        state = "normal";
        index += 1;
      }
      continue;
    }

    if (state === "single") {
      if (char === "'" && next === "'") {
        index += 1;
      } else if (char === "'") {
        state = "normal";
      }
      continue;
    }

    if (state === "double") {
      if (char === "\"" && next === "\"") {
        index += 1;
      } else if (char === "\"") {
        state = "normal";
      }
      continue;
    }

    if (state === "backtick") {
      if (char === "`") {
        state = "normal";
      }
      continue;
    }

    if (state === "bracket") {
      if (char === "]" && next === "]") {
        index += 1;
      } else if (char === "]") {
        state = "normal";
      }
      continue;
    }

    if (state === "dollarQuoted") {
      if (
        char === "$" &&
        dollarQuoteTag.length > 0 &&
        query.startsWith(dollarQuoteTag, index)
      ) {
        index += dollarQuoteTag.length - 1;
        dollarQuoteTag = "";
        state = "normal";
      }
      continue;
    }

    if (char === "-" && next === "-") {
      state = "lineComment";
      index += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      state = "blockComment";
      index += 1;
      continue;
    }

    if (char === "'") {
      state = "single";
      continue;
    }

    if (char === "\"") {
      state = "double";
      continue;
    }

    if (char === "`") {
      state = "backtick";
      continue;
    }

    if (char === "[") {
      state = "bracket";
      continue;
    }

    if (char === "$") {
      const tag = readDollarQuoteTag(query, index);
      if (tag) {
        dollarQuoteTag = tag;
        state = "dollarQuoted";
        index += tag.length - 1;
      }
      continue;
    }

    if (char === "?") {
      legacyPositionalCount += 1;
      occurrences.push({
        kind: "legacyPositional",
        name: `p${legacyPositionalCount}`,
        start: index,
        end: index + 1,
      });
      continue;
    }

    if (char !== ":") {
      continue;
    }

    if (next === ":" || query[index - 1] === ":") {
      continue;
    }

    if (!isIdentifierStart(next)) {
      continue;
    }

    const start = index;
    index += 2;
    while (index < query.length && isIdentifierPart(query[index])) {
      index += 1;
    }
    occurrences.push({
      kind: "named",
      name: query.slice(start + 1, index),
      start,
      end: index,
    });
    index -= 1;
  }

  return occurrences;
}

function readDollarQuoteTag(query: string, start: number) {
  let index = start + 1;

  if (query[index] === "$") {
    return "$$";
  }

  if (!isIdentifierStart(query[index])) {
    return undefined;
  }

  index += 1;
  while (index < query.length && isIdentifierPart(query[index])) {
    index += 1;
  }

  if (query[index] !== "$") {
    return undefined;
  }

  return query.slice(start, index + 1);
}

function detectAzureSqlParameters(query: string): DetectedParameter[] {
  const { occurrences } = analyzeAzureSqlParameters(query);
  const seen = new Set<string>();
  const parameters: DetectedParameter[] = [];

  for (const occurrence of occurrences) {
    if (seen.has(occurrence.name)) {
      continue;
    }

    seen.add(occurrence.name);
    parameters.push({
      name: occurrence.name,
      mode: "positional",
      ordinal: parameters.length + 1,
    });
  }

  return parameters;
}

function rewriteAzureSqlParameters(
  query: string,
  parameters: DetectedParameter[],
): string {
  if (parameters.length === 0) {
    return query;
  }

  const driverNames = new Map(
    parameters.map((parameter, index) => [parameter.name, `@P${index + 1}`]),
  );
  const { occurrences } = analyzeAzureSqlParameters(query);
  let rewritten = "";
  let lastIndex = 0;

  for (const occurrence of occurrences) {
    const driverName = driverNames.get(occurrence.name);
    if (!driverName) {
      continue;
    }

    rewritten += query.slice(lastIndex, occurrence.start);
    rewritten += driverName;
    lastIndex = occurrence.end;
  }

  return rewritten + query.slice(lastIndex);
}

function analyzeAzureSqlParameters(query: string) {
  const tokens = scanAzureSqlTokens(query);
  const declared = collectAzureSqlDeclaredVariables(tokens);
  const occurrences = tokens
    .filter((token): token is Extract<AzureSqlToken, { kind: "param" }> =>
      token.kind === "param",
    )
    .filter((token) => !declared.has(token.name))
    .map((token) => ({
      name: token.name,
      start: token.start,
      end: token.end,
    }));

  return { occurrences, declared };
}

function scanAzureSqlTokens(query: string): AzureSqlToken[] {
  const tokens: AzureSqlToken[] = [];
  let state: "normal" | "single" | "double" | "bracket" | "lineComment" | "blockComment" =
    "normal";
  let blockCommentDepth = 0;

  for (let index = 0; index < query.length; index += 1) {
    const char = query[index];
    const next = query[index + 1];

    if (state === "lineComment") {
      if (char === "\n") {
        state = "normal";
      }
      continue;
    }

    if (state === "blockComment") {
      if (char === "/" && next === "*") {
        blockCommentDepth += 1;
        index += 1;
        continue;
      }
      if (char === "*" && next === "/") {
        blockCommentDepth -= 1;
        index += 1;
        if (blockCommentDepth === 0) {
          state = "normal";
        }
      }
      continue;
    }

    if (state === "single") {
      if (char === "'" && next === "'") {
        index += 1;
      } else if (char === "'") {
        state = "normal";
      }
      continue;
    }

    if (state === "double") {
      if (char === "\"" && next === "\"") {
        index += 1;
      } else if (char === "\"") {
        state = "normal";
      }
      continue;
    }

    if (state === "bracket") {
      if (char === "]" && next === "]") {
        index += 1;
      } else if (char === "]") {
        state = "normal";
      }
      continue;
    }

    if (char === "-" && next === "-") {
      state = "lineComment";
      index += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      state = "blockComment";
      blockCommentDepth = 1;
      index += 1;
      continue;
    }

    if (char === "'") {
      state = "single";
      continue;
    }

    if (char === "\"") {
      state = "double";
      continue;
    }

    if (char === "[") {
      state = "bracket";
      continue;
    }

    if (isIdentifierStart(char)) {
      const start = index;
      index += 1;
      while (index < query.length && isIdentifierPart(query[index])) {
        index += 1;
      }
      const value = query.slice(start, index);
      tokens.push({
        kind: "word",
        value,
        upperValue: value.toUpperCase(),
        start,
        end: index,
      });
      index -= 1;
      continue;
    }

    if (char === "@") {
      if (next === "@") {
        index += 1;
        continue;
      }

      if (!isIdentifierStart(next)) {
        continue;
      }

      const start = index;
      index += 2;
      while (index < query.length && isIdentifierPart(query[index])) {
        index += 1;
      }
      tokens.push({
        kind: "param",
        name: query.slice(start + 1, index),
        start,
        end: index,
      });
      index -= 1;
      continue;
    }

    if (char === ",") {
      tokens.push({ kind: "comma", start: index, end: index + 1 });
      continue;
    }

    if (char === ";") {
      tokens.push({ kind: "semicolon", start: index, end: index + 1 });
      continue;
    }

    if (char === "(") {
      tokens.push({ kind: "openParen", start: index, end: index + 1 });
      continue;
    }

    if (char === ")") {
      tokens.push({ kind: "closeParen", start: index, end: index + 1 });
    }
  }

  return tokens;
}

function collectAzureSqlDeclaredVariables(tokens: AzureSqlToken[]) {
  const declared = new Set<string>();

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token) {
      continue;
    }

    if (token.kind !== "word" || token.upperValue !== "DECLARE") {
      continue;
    }

    collectAzureSqlDeclareStatementVariables(tokens, index + 1, declared);
  }

  return declared;
}

function collectAzureSqlDeclareStatementVariables(
  tokens: AzureSqlToken[],
  startIndex: number,
  declared: Set<string>,
) {
  let expectingVariable = true;
  let parenDepth = 0;

  for (let index = startIndex; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token) {
      return;
    }

    if (token.kind === "semicolon" && parenDepth === 0) {
      return;
    }

    if (
      token.kind === "word" &&
      parenDepth === 0 &&
      !expectingVariable &&
      AZURE_SQL_STATEMENT_STARTERS.has(token.upperValue)
    ) {
      return;
    }

    if (token.kind === "openParen") {
      parenDepth += 1;
      continue;
    }

    if (token.kind === "closeParen") {
      parenDepth = Math.max(0, parenDepth - 1);
      continue;
    }

    if (expectingVariable) {
      if (token.kind === "param") {
        declared.add(token.name);
        expectingVariable = false;
        continue;
      }

      if (token.kind !== "comma") {
        return;
      }
      continue;
    }

    if (token.kind === "comma" && parenDepth === 0) {
      expectingVariable = true;
    }
  }
}

function detectMongoParameters(query: string): DetectedParameter[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(query);
  } catch {
    return [];
  }

  const names = new Set<string>();
  collectMongoParameterNames(parsed, names);
  return Array.from(names).map((name) => ({ name, mode: "named" as const }));
}

function collectMongoParameterNames(value: unknown, names: Set<string>) {
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectMongoParameterNames(entry, names);
    }
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  const entries = Object.entries(value);
  if (
    entries.length === 1 &&
    entries[0]?.[0] === "$param" &&
    typeof entries[0][1] === "string" &&
    isValidVariableName(entries[0][1])
  ) {
    names.add(entries[0][1]);
    return;
  }

  for (const entryValue of Object.values(value)) {
    collectMongoParameterNames(entryValue, names);
  }
}

function detectNeo4jParameters(query: string): DetectedParameter[] {
  const names = new Set<string>();
  const pattern = /(^|[^A-Za-z0-9_])\$([A-Za-z_][A-Za-z0-9_]*)/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(query)) !== null) {
    const name = match[2];
    if (name) {
      names.add(name);
    }
  }

  return Array.from(names).map((name) => ({ name, mode: "named" }));
}

function normalizeScope(value: unknown): StoredVariableScope | undefined {
  return value === "app" ||
    value === "project" ||
    value === "tab" ||
    value === "session"
    ? value
    : undefined;
}

function normalizeVariableType(value: unknown): StoredVariableType | undefined {
  return STORED_VARIABLE_TYPES.includes(value as StoredVariableType)
    ? (value as StoredVariableType)
    : undefined;
}

function assertIntegerSafe(value: number) {
  if (value > MAX_SAFE_SQL_INTEGER || value < MIN_SAFE_SQL_INTEGER) {
    throw new Error("Integer variable values must be within JavaScript's safe integer range.");
  }
}

function isIdentifierStart(value: string | undefined) {
  return value !== undefined && /[A-Za-z_]/.test(value);
}

function isIdentifierPart(value: string | undefined) {
  return value !== undefined && /[A-Za-z0-9_]/.test(value);
}

function isJsonValue(value: unknown): value is JsonValue {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return true;
  }

  if (typeof value === "number") {
    return Number.isFinite(value);
  }

  if (Array.isArray(value)) {
    return value.every(isJsonValue);
  }

  if (!isRecord(value)) {
    return false;
  }

  return Object.values(value).every(isJsonValue);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
