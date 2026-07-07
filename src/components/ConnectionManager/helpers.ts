import type {
  AzureSqlAuth,
  AzureSqlSchemaVisibility,
  ConnectionConfig,
  DatabaseKind,
} from "../../types";

export function makeDraft(
  kind: DatabaseKind,
  id: string = crypto.randomUUID(),
  name = "",
): ConnectionConfig {
  switch (kind) {
    case "postgresql":
      return {
        id,
        name,
        kind,
        host: "localhost",
        port: 5432,
        database: "postgres",
        username: "postgres",
        password: "",
        ssl: false,
      };
    case "mysql":
      return {
        id,
        name,
        kind,
        host: "localhost",
        port: 3306,
        database: "",
        username: "root",
        password: "",
        sslMode: "preferred",
      };
    case "sqlite":
      return {
        id,
        name,
        kind,
        filePath: "",
      };
    case "mongodb":
      return {
        id,
        name,
        kind,
        connectionString: "mongodb://localhost:27017",
      };
    case "neo4j":
      return {
        id,
        name,
        kind,
        uri: "bolt://localhost:7687",
        username: "neo4j",
        password: "",
      };
    case "azuresql":
      return {
        id,
        name,
        kind,
        server: "",
        port: 1433,
        database: "",
        encrypt: true,
        trustServerCertificate: false,
        schemaVisibility: "dboOnly",
        auth: makeAzureSqlAuth("sql"),
      };
  }
}

export function makeAzureSqlAuth(mode: AzureSqlAuth["mode"]): AzureSqlAuth {
  switch (mode) {
    case "sql":
      return {
        mode,
        username: "",
        password: "",
      };
    case "entraDeveloper":
      return {
        mode,
      };
    case "entraServicePrincipal":
      return {
        mode,
        tenantId: "",
        clientId: "",
        clientSecret: "",
      };
    case "entraManagedIdentity":
      return {
        mode,
      };
  }
}

export function parseDatabaseKind(value: string): DatabaseKind {
  const valid: DatabaseKind[] = ["postgresql", "mysql", "sqlite", "mongodb", "neo4j", "azuresql"];
  return valid.includes(value as DatabaseKind) ? (value as DatabaseKind) : "postgresql";
}

export function parseAzureSqlAuthMode(value: string): AzureSqlAuth["mode"] {
  const valid: AzureSqlAuth["mode"][] = ["sql", "entraDeveloper", "entraServicePrincipal", "entraManagedIdentity"];
  return valid.includes(value as AzureSqlAuth["mode"]) ? (value as AzureSqlAuth["mode"]) : "sql";
}

export function parseAzureSqlSchemaVisibility(value: string): AzureSqlSchemaVisibility {
  return value === "all" ? "all" : "dboOnly";
}
