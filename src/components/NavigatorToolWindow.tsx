import { SchemaBrowser } from "./SchemaBrowser";
import type { ProjectTreeNodeState } from "../hooks/useProjectWorkspace";
import type {
  ConnectionConfig,
  ProjectEntry,
  SchemaNode,
  WorkspaceProject,
} from "../types";

export interface NavigatorToolWindowProps {
  project?: WorkspaceProject;
  projectTreeState: Record<string, ProjectTreeNodeState>;
  connections: ConnectionConfig[];
  activeConnectionId?: string;
  onActiveConnectionChange: (connectionId: string) => void;
  onOpenProject: () => void;
  onCloseProject: () => void;
  onRefreshProject: () => void;
  onToggleProjectNode: (node?: ProjectEntry) => void;
  onOpenProjectFile: (path: string) => void;
  loadChildren: (
    connection: ConnectionConfig,
    node?: SchemaNode,
  ) => Promise<SchemaNode[]>;
}

export function NavigatorToolWindow(props: NavigatorToolWindowProps) {
  return <SchemaBrowser {...props} />;
}
