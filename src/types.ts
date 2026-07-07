export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export type DatabaseKind =
  | "postgresql"
  | "mysql"
  | "sqlite"
  | "mongodb"
  | "neo4j"
  | "azuresql";

export type TabSwitchingMode = "cycle" | "lastViewed";
export type EditorWordWrapMode = "off" | "on";
export type EditorRenderWhitespaceMode =
  | "none"
  | "selection"
  | "boundary"
  | "all";
export type ToastTone = "info" | "success" | "error";
export type AzureSqlSchemaVisibility = "dboOnly" | "all";
export type QueryResultOutputFormat = "table" | "json" | "graph";
export type ResultExportFileFormat = "csv" | "json";
export type DefaultNewTabConnectionMode = "active" | "none";
export type ResultsInitialActivePane = "firstResult" | "logs";
export type ProjectFileFilterMode = "all" | "queryFiles";
export type ToolWindowId =
  | "projectFiles"
  | "databaseSchemas"
  | "searchResults"
  | "queryHistory"
  | "snippets"
  | "diagnosticsLogs"
  | "storedVariables";
export type ToolWindowSide = "left" | "right";
export type ToolWindowTabDragSource =
  | {
      kind: "dock";
      side: ToolWindowSide;
    }
  | {
      kind: "floating";
      modalId: string;
    };
export type AppColorScheme =
  | "dbadger-dark"
  | "visual-studio-dark"
  | "visual-studio-light"
  | "jetbrains-darcula"
  | "jetbrains-light";
export type EditorColorScheme =
  | "dbadger-dark"
  | "visual-studio-dark"
  | "visual-studio-light"
  | "jetbrains-darcula"
  | "jetbrains-light";

interface BaseConnection {
  id: string;
  name: string;
  kind: DatabaseKind;
}

export interface PostgreSqlConnection extends BaseConnection {
  kind: "postgresql";
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  ssl: boolean;
}

export type MySqlSslMode = "disabled" | "preferred" | "required";

export interface MySqlConnection extends BaseConnection {
  kind: "mysql";
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  sslMode: MySqlSslMode;
}

export interface SqliteConnection extends BaseConnection {
  kind: "sqlite";
  filePath: string;
}

export interface MongoDbConnection extends BaseConnection {
  kind: "mongodb";
  connectionString: string;
  database?: string;
}

export interface Neo4jConnection extends BaseConnection {
  kind: "neo4j";
  uri: string;
  username: string;
  password: string;
  database?: string;
}

export interface AzureSqlConnection extends BaseConnection {
  kind: "azuresql";
  server: string;
  port: number;
  database: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
  schemaVisibility: AzureSqlSchemaVisibility;
  auth: AzureSqlAuth;
}

export type AzureSqlAuth =
  | {
      mode: "sql";
      username: string;
      password: string;
    }
  | {
      mode: "entraDeveloper";
    }
  | {
      mode: "entraServicePrincipal";
      tenantId: string;
      clientId: string;
      clientSecret: string;
    }
  | {
      mode: "entraManagedIdentity";
      clientId?: string;
    };

export type ConnectionConfig =
  | PostgreSqlConnection
  | MySqlConnection
  | SqliteConnection
  | MongoDbConnection
  | Neo4jConnection
  | AzureSqlConnection;

export type QueryParameterValue =
  | { type: "null" }
  | { type: "boolean"; value: boolean }
  | { type: "integer"; value: number }
  | { type: "float"; value: number }
  | { type: "string"; value: string }
  | { type: "json"; value: JsonValue };

export interface QueryParameters {
  positional?: QueryParameterValue[];
  named?: Record<string, QueryParameterValue>;
}

export type StoredVariableScope = "app" | "project" | "tab" | "session";
export type StoredVariableType =
  | "null"
  | "boolean"
  | "integer"
  | "float"
  | "string"
  | "json";

export interface StoredVariableBase {
  id: string;
  name: string;
  scope: StoredVariableScope;
  type: StoredVariableType;
  isSecret: boolean;
  updatedAt: string;
  description?: string;
}

export type StoredVariable = StoredVariableBase &
  (
    | {
        isSecret: false;
        value: JsonValue;
        keychainRef?: never;
      }
    | {
        isSecret: true;
        keychainRef: string;
        value?: never;
      }
  );

export interface StoredVariablesSettings {
  app: StoredVariable[];
}

export interface QuerySnippet {
  id: string;
  name: string;
  databaseKinds: DatabaseKind[];
  query: string;
  tags: string[];
  folderPath?: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SnippetLibrary {
  version: 1;
  snippets: QuerySnippet[];
}

export interface SnippetSettings {
  app: QuerySnippet[];
}

export interface StoredConnections {
  version: 1;
  connections: ConnectionConfig[];
}

export type AppSettingsSchemaVersion = "1.0.0";

export interface AppSettings {
  workspace: {
    tabSwitchingMode: TabSwitchingMode;
    scratchpadSession: ScratchpadSession;
    restoreProjectOnLaunch: boolean;
    restoreScratchpadOnLaunch: boolean;
    confirmBeforeClosingDirtyTabs: boolean;
    confirmBeforeClosingWindow: boolean;
    rememberActiveConnection: boolean;
    defaultNewTabConnectionMode: DefaultNewTabConnectionMode;
    activeConnectionId?: string;
  };
  editor: {
    wordWrap: EditorWordWrapMode;
    lineNumbers: boolean;
    renderWhitespace: EditorRenderWhitespaceMode;
    scrollBeyondLastLine: boolean;
    tabSize: number;
    insertSpaces: boolean;
    fontSize: number;
    lineHeight: number;
    minimap: boolean;
    fontLigatures: boolean;
  };
  results: {
    showColumnTypes: boolean;
    showRowNumbers: boolean;
    rowLimit: number;
    initialActivePane: ResultsInitialActivePane;
    rememberLastOutputFormat: boolean;
    defaultOutputFormats: Record<DatabaseKind, QueryResultOutputFormat>;
  };
  layout: {
    toolWindows: ToolWindowLayoutState;
    toolWindowDefaults: ToolWindowDefaults;
    editorResultsPaneRatio: number;
  };
  notifications: {
    maxVisibleToasts: number;
    successToastDurationMs: number;
    errorToastDurationMs: number;
  };
  appearance: {
    appColorScheme: AppColorScheme;
    editorColorScheme: EditorColorScheme;
  };
  project: {
    showHiddenFiles: boolean;
    fileFilterMode: ProjectFileFilterMode;
    restoreExpandedFolders: boolean;
    findReplaceAutoRefresh: boolean;
    expandedPaths: string[];
  };
  queryHistory: QueryHistorySettings;
  diagnostics: {
    debugConsoleLogging: boolean;
  };
  variables: StoredVariablesSettings;
  snippets: SnippetSettings;
  recentFiles: RecentFileEntry[];
  recentProjects: RecentProjectEntry[];
  activeProjectRootPath?: string;
}

export interface ToolWindowDockState {
  activeId?: ToolWindowId;
  order: ToolWindowId[];
  width?: number;
}

export interface ToolWindowFloatingModalState {
  id: string;
  activeId?: ToolWindowId;
  order: ToolWindowId[];
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export interface ToolWindowLayoutState {
  leftDock: ToolWindowDockState;
  rightDock: ToolWindowDockState;
  floatingModals: ToolWindowFloatingModalState[];
  openIds: ToolWindowId[];
}

export interface ToolWindowDefaultSettings {
  openOnStartup: boolean;
  defaultSide: ToolWindowSide;
}

export type ToolWindowDefaults = Record<ToolWindowId, ToolWindowDefaultSettings>;

/** Derive all leaf dot-notation paths from a nested object type. */
type PathsOf<T, P extends string = ""> = T extends object
  ? {
      [K in keyof T & string]: T[K] extends object
        ? PathsOf<T[K], `${P}${K}.`>
        : `${P}${K}`;
    }[keyof T & string]
  : never;

export type AppSettingsPath = PathsOf<AppSettings>;

export interface StoredAppSettings {
  version: AppSettingsSchemaVersion;
  settings: Partial<AppPreferencesSettings>;
}

export interface AppPreferencesSettings {
  workspace: Pick<
    AppSettings["workspace"],
    | "tabSwitchingMode"
    | "restoreProjectOnLaunch"
    | "restoreScratchpadOnLaunch"
    | "confirmBeforeClosingDirtyTabs"
    | "confirmBeforeClosingWindow"
    | "rememberActiveConnection"
    | "defaultNewTabConnectionMode"
  >;
  editor: AppSettings["editor"];
  results: AppSettings["results"];
  layout: Omit<AppSettings["layout"], "toolWindows">;
  notifications: AppSettings["notifications"];
  appearance: AppSettings["appearance"];
  project: Omit<AppSettings["project"], "expandedPaths">;
  queryHistory: Omit<QueryHistorySettings, "entries">;
  diagnostics: AppSettings["diagnostics"];
}

export interface AppSessionState {
  version: 1;
  workspace: {
    scratchpadSession: ScratchpadSession;
    activeConnectionId?: string;
  };
  project: {
    expandedPaths: string[];
  };
  recentFiles: RecentFileEntry[];
  recentProjects: RecentProjectEntry[];
  activeProjectRootPath?: string;
}

export interface AppLayoutStateStore {
  version: 1;
  layout: {
    toolWindows: ToolWindowLayoutState;
  };
}

export interface QueryHistoryStore {
  version: 1;
  entries: QueryHistoryEntry[];
}

export interface AppVariablesStore {
  version: 1;
  variables: StoredVariable[];
}

export type AppSettingsExportScope =
  | "preferences"
  | "preferencesAndLibraries"
  | "fullBackup";

export interface AppSettingsExportPayload {
  version: 1;
  scope: AppSettingsExportScope;
  exportedAt: string;
  preferences: StoredAppSettings;
  session?: AppSessionState;
  layout?: AppLayoutStateStore;
  queryHistory?: QueryHistoryStore;
  snippets?: SnippetLibrary;
  variables?: AppVariablesStore;
}

export interface RecentFileEntry {
  path: string;
  name: string;
  lastOpenedAt: string;
}

export interface RecentProjectEntry {
  path: string;
  name: string;
  lastOpenedAt: string;
}

export interface AppToast {
  id: string;
  tone: ToastTone;
  title: string;
  message?: string;
  durationMs?: number;
}

export type SchemaNodeKind =
  | "database"
  | "schema"
  | "table"
  | "view"
  | "function"
  | "procedure"
  | "collection"
  | "column"
  | "field"
  | "label"
  | "property"
  | "relationshipType";

export interface SchemaNode {
  id: string;
  label: string;
  kind: SchemaNodeKind;
  leaf: boolean;
  path: string[];
  description?: string | null;
  meta?: Record<string, string> | null;
}

export interface WorkspaceProject {
  rootPath: string;
  name: string;
}

export interface EditorNavigationTarget {
  path: string;
  lineNumber: number;
  column: number;
}

export interface ScratchpadTabSnapshot {
  id: string;
  title: string;
  connectionId?: string;
  databaseKind?: DatabaseKind;
  query: string;
  variables?: StoredVariable[];
}

export interface ScratchpadSession {
  tabs: ScratchpadTabSnapshot[];
  activeTabId?: string;
}

export type ProjectEntryKind = "directory" | "file";

export interface ProjectEntry {
  name: string;
  path: string;
  kind: ProjectEntryKind;
}

export interface ProjectSearchMatch {
  occurrenceIndex?: number;
  lineNumber: number;
  column: number;
  lineText: string;
  matchText?: string;
  replacementText?: string;
  replacementLineText?: string;
}

export interface ProjectSearchFileResult {
  path: string;
  relativePath: string;
  content: string;
  matches: ProjectSearchMatch[];
  replacementContent?: string;
  replacementCount?: number;
}

export interface ProjectSearchSummary {
  files: ProjectSearchFileResult[];
  scannedFileCount: number;
  matchedFileCount: number;
  totalMatchCount: number;
}

export type QueryTabSource =
  | {
      kind: "scratchpad";
    }
  | {
      kind: "file";
      path: string;
    };

export interface QueryTab {
  id: string;
  title: string;
  connectionId?: string;
  databaseKind?: DatabaseKind;
  query: string;
  source: QueryTabSource;
  savedQuery?: string;
  variables?: StoredVariable[];
}

export type QueryHistoryStatus = "success" | "failure";

export interface QueryHistoryEntry {
  id: string;
  connectionId: string;
  connectionName: string;
  connectionKind: DatabaseKind;
  query: string;
  executedAt: string;
  durationMs: number;
  resultSetCount: number;
  rowCounts: Array<number | null>;
  status: QueryHistoryStatus;
  result?: QueryExecutionResult;
  errorMessage?: string;
}

export interface QueryHistorySettings {
  enabled: boolean;
  recordQueryText: boolean;
  recordResultSnapshots: boolean;
  snapshotRowLimit: number;
  recordFailedQueries: boolean;
  maxEntries: number;
  maxAgeDays: number;
  entries: QueryHistoryEntry[];
}

export interface ConnectionTestResult {
  success: boolean;
  message: string;
}

export interface ResultSummary {
  rows?: number | null;
  details?: JsonValue | null;
}

export type QueryLogTone = "info" | "success" | "error";

export interface SqlResultColumn {
  key: string;
  name: string;
  dataType: string;
  nullable?: boolean | null;
}

export interface TableQueryResultSet {
  kind: "table";
  columns: SqlResultColumn[];
  rows: Record<string, JsonValue>[];
  rowCount: number;
  message?: string | null;
}

export interface DocumentQueryResultSet {
  kind: "documents";
  documents: JsonValue[];
  rowCount: number;
  summary?: ResultSummary | null;
  graph?: GraphResultData | null;
}

export interface MessageQueryResultSet {
  kind: "message";
  message: string;
  summary?: ResultSummary | null;
}

export type QueryResultSetData =
  | TableQueryResultSet
  | DocumentQueryResultSet
  | MessageQueryResultSet;

export interface GraphResultNode {
  id: string;
  labels: string[];
  properties: Record<string, JsonValue>;
}

export interface GraphResultEdge {
  id: string;
  type: string;
  startNodeId: string;
  endNodeId: string;
  properties: Record<string, JsonValue>;
}

export interface GraphResultData {
  nodes: GraphResultNode[];
  edges: GraphResultEdge[];
}

export interface QueryResultSet {
  id: string;
  label: string;
  result: QueryResultSetData;
}

export interface QueryLogEntry {
  id: string;
  tone: QueryLogTone;
  title: string;
  message?: string | null;
  statementIndex?: number | null;
}

export interface QueryExecutionResult {
  resultSets: QueryResultSet[];
  logs: QueryLogEntry[];
  executionTimeMs: number;
}

export interface QueryResultState {
  databaseKind: DatabaseKind;
  execution: QueryExecutionResult;
}

export type QueryExecutionStatus = "idle" | "running";

export interface QueryTabExecutionState {
  status: QueryExecutionStatus;
  databaseKind?: DatabaseKind;
  result?: QueryExecutionResult;
  resultKey?: string;
  error?: string;
  executionId?: string;
}

export interface QueryResultsUiState {
  activeViewId?: string;
  labelOverrides: Record<string, string>;
  editingTabId: string | null;
  selectedFormats: Record<string, QueryResultOutputFormat>;
}

export interface QueryWorkspaceTab {
  tab: QueryTab;
  execution: QueryTabExecutionState;
  resultsUi: QueryResultsUiState;
}

export interface CommandError {
  code: string;
  message: string;
}

function isMessageObject(e: unknown): e is { message: string } {
  return (
    typeof e === "object" &&
    e !== null &&
    "message" in e &&
    typeof (e as Record<string, unknown>).message === "string"
  );
}

/** Extract a human-readable message from a Tauri invoke error. */
export function extractErrorMessage(error: unknown): string {
  if (isMessageObject(error)) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
