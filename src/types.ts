export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export type DatabaseKind =
  | "postgresql"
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
export type ToolWindowId = "projectFiles" | "databaseSchemas" | "searchResults";
export type ToolWindowSide = "left" | "right";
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
  | SqliteConnection
  | MongoDbConnection
  | Neo4jConnection
  | AzureSqlConnection;

export interface StoredConnections {
  version: 1;
  connections: ConnectionConfig[];
}

export interface AppSettings {
  workspace: {
    tabSwitchingMode: TabSwitchingMode;
    scratchpadSession: ScratchpadSession;
    restoreSessionOnLaunch: boolean;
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
    expandedPaths: string[];
  };
  recentFiles: RecentFileEntry[];
  recentProjects: RecentProjectEntry[];
  activeProjectRootPath?: string;
}

export interface ToolWindowDockState {
  activeId?: ToolWindowId;
  order: ToolWindowId[];
  widths: Partial<Record<ToolWindowId, number>>;
}

export interface ToolWindowLayoutState {
  leftDock: ToolWindowDockState;
  rightDock: ToolWindowDockState;
  openIds: ToolWindowId[];
}

export interface ToolWindowDefaultSettings {
  openOnStartup: boolean;
  defaultSide: ToolWindowSide;
}

export type ToolWindowDefaults = Record<ToolWindowId, ToolWindowDefaultSettings>;

export type AppSettingsPath =
  | "workspace.tabSwitchingMode"
  | "workspace.restoreSessionOnLaunch"
  | "workspace.restoreProjectOnLaunch"
  | "workspace.restoreScratchpadOnLaunch"
  | "workspace.confirmBeforeClosingDirtyTabs"
  | "workspace.confirmBeforeClosingWindow"
  | "workspace.rememberActiveConnection"
  | "workspace.defaultNewTabConnectionMode"
  | "editor.wordWrap"
  | "editor.lineNumbers"
  | "editor.renderWhitespace"
  | "editor.scrollBeyondLastLine"
  | "editor.tabSize"
  | "editor.insertSpaces"
  | "editor.fontSize"
  | "editor.lineHeight"
  | "editor.minimap"
  | "editor.fontLigatures"
  | "results.showColumnTypes"
  | "results.showRowNumbers"
  | "results.rowLimit"
  | "results.initialActivePane"
  | "results.rememberLastOutputFormat"
  | "results.defaultOutputFormats.postgresql"
  | "results.defaultOutputFormats.sqlite"
  | "results.defaultOutputFormats.mongodb"
  | "results.defaultOutputFormats.neo4j"
  | "results.defaultOutputFormats.azuresql"
  | "layout.toolWindowDefaults.projectFiles.openOnStartup"
  | "layout.toolWindowDefaults.projectFiles.defaultSide"
  | "layout.toolWindowDefaults.databaseSchemas.openOnStartup"
  | "layout.toolWindowDefaults.databaseSchemas.defaultSide"
  | "layout.toolWindowDefaults.searchResults.openOnStartup"
  | "layout.toolWindowDefaults.searchResults.defaultSide"
  | "layout.editorResultsPaneRatio"
  | "notifications.maxVisibleToasts"
  | "notifications.successToastDurationMs"
  | "notifications.errorToastDurationMs"
  | "appearance.appColorScheme"
  | "appearance.editorColorScheme"
  | "project.showHiddenFiles"
  | "project.fileFilterMode"
  | "project.restoreExpandedFolders";

export interface StoredAppSettings {
  version: 3;
  settings: Partial<AppSettings>;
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
  | "label"
  | "relationshipType";

export interface SchemaNode {
  id: string;
  label: string;
  kind: SchemaNodeKind;
  leaf: boolean;
  path: string[];
  description?: string;
  meta?: Record<string, string>;
}

export interface WorkspaceProject {
  rootPath: string;
  name: string;
}

export interface ScratchpadTabSnapshot {
  id: string;
  title: string;
  connectionId?: string;
  query: string;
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
  lineNumber: number;
  column: number;
  lineText: string;
}

export interface ProjectSearchFileResult {
  path: string;
  relativePath: string;
  matches: ProjectSearchMatch[];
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
  query: string;
  source: QueryTabSource;
  savedQuery?: string;
}

export interface ConnectionTestResult {
  success: boolean;
  message: string;
}

export interface ResultSummary {
  rows?: number;
  details?: JsonValue;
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
  message?: string;
}

export interface DocumentQueryResultSet {
  kind: "documents";
  documents: JsonValue[];
  rowCount: number;
  summary?: ResultSummary;
  graph?: GraphResultData;
}

export interface MessageQueryResultSet {
  kind: "message";
  message: string;
  summary?: ResultSummary;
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
  message?: string;
  statementIndex?: number;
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

export interface CommandError {
  code: string;
  message: string;
}

/** Extract a human-readable message from a Tauri invoke error. */
export function extractErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as CommandError).message === "string"
  ) {
    return (error as CommandError).message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
