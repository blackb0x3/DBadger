import { SchemaBrowser, type SchemaBrowserProps } from "./SchemaBrowser";

export type DatabaseSchemasToolWindowProps = SchemaBrowserProps;

export function DatabaseSchemasToolWindow(props: DatabaseSchemasToolWindowProps) {
  return <SchemaBrowser {...props} />;
}
