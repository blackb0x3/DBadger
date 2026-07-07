import { databaseLabel } from "../../lib/query";
import type { ConnectionConfig, DatabaseKind } from "../../types";
import { AzureSqlAuthFields } from "./AzureSqlAuthFields";
import { Field } from "./Field";
import {
  makeAzureSqlAuth,
  parseAzureSqlAuthMode,
  parseAzureSqlSchemaVisibility,
} from "./helpers";

export function ConnectionFields({
  draft,
  onChange,
}: {
  draft: ConnectionConfig;
  onChange: (connection: ConnectionConfig) => void;
}) {
  switch (draft.kind) {
    case "postgresql":
      return (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Field label="Host">
              <input className="db-input" value={draft.host} onChange={(event) => onChange({ ...draft, host: event.currentTarget.value })} />
            </Field>
            <Field label="Port">
              <input
                className="db-input"
                type="number"
                value={draft.port}
                onChange={(event) => onChange({ ...draft, port: Number(event.currentTarget.value) || 5432 })}
              />
            </Field>
            <Field label="Database">
              <input className="db-input" value={draft.database} onChange={(event) => onChange({ ...draft, database: event.currentTarget.value })} />
            </Field>
            <Field label="SSL">
              <select
                className="db-input"
                value={draft.ssl ? "true" : "false"}
                onChange={(event) => onChange({ ...draft, ssl: event.currentTarget.value === "true" })}
              >
                <option value="false">Disable</option>
                <option value="true">Require</option>
              </select>
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Username">
              <input className="db-input" value={draft.username} onChange={(event) => onChange({ ...draft, username: event.currentTarget.value })} />
            </Field>
            <Field label="Password">
              <input className="db-input" type="password" value={draft.password} onChange={(event) => onChange({ ...draft, password: event.currentTarget.value })} />
            </Field>
          </div>
        </>
      );
    case "mysql":
      return (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Field label="Host">
              <input className="db-input" value={draft.host} onChange={(event) => onChange({ ...draft, host: event.currentTarget.value })} />
            </Field>
            <Field label="Port">
              <input
                className="db-input"
                type="number"
                value={draft.port}
                onChange={(event) => onChange({ ...draft, port: Number(event.currentTarget.value) || 3306 })}
              />
            </Field>
            <Field label="Database">
              <input className="db-input" value={draft.database} onChange={(event) => onChange({ ...draft, database: event.currentTarget.value })} />
            </Field>
            <Field label="SSL mode">
              <select
                className="db-input"
                value={draft.sslMode}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    sslMode:
                      event.currentTarget.value === "disabled" ||
                      event.currentTarget.value === "required"
                        ? event.currentTarget.value
                        : "preferred",
                  })
                }
              >
                <option value="disabled">Disabled</option>
                <option value="preferred">Preferred</option>
                <option value="required">Required</option>
              </select>
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Username">
              <input className="db-input" value={draft.username} onChange={(event) => onChange({ ...draft, username: event.currentTarget.value })} />
            </Field>
            <Field label="Password">
              <input className="db-input" type="password" value={draft.password} onChange={(event) => onChange({ ...draft, password: event.currentTarget.value })} />
            </Field>
          </div>
        </>
      );
    case "sqlite":
      return (
        <Field label="SQLite file path">
          <input
            className="db-input"
            value={draft.filePath}
            onChange={(event) => onChange({ ...draft, filePath: event.currentTarget.value })}
            placeholder="/Users/me/data/app.db"
          />
        </Field>
      );
    case "mongodb":
      return (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Connection string">
            <input
              className="db-input"
              value={draft.connectionString}
              onChange={(event) => onChange({ ...draft, connectionString: event.currentTarget.value })}
              placeholder="mongodb://localhost:27017"
            />
          </Field>
          <Field label="Default database">
            <input
              className="db-input"
              value={draft.database ?? ""}
              onChange={(event) => onChange({ ...draft, database: event.currentTarget.value || undefined })}
              placeholder="sample_mflix"
            />
          </Field>
        </div>
      );
    case "neo4j":
      return (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Bolt URI">
              <input
                className="db-input"
                value={draft.uri}
                onChange={(event) => onChange({ ...draft, uri: event.currentTarget.value })}
                placeholder="bolt://localhost:7687"
              />
            </Field>
            <Field label="Database">
              <input
                className="db-input"
                value={draft.database ?? ""}
                onChange={(event) => onChange({ ...draft, database: event.currentTarget.value || undefined })}
                placeholder="neo4j"
              />
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Username">
              <input className="db-input" value={draft.username} onChange={(event) => onChange({ ...draft, username: event.currentTarget.value })} />
            </Field>
            <Field label="Password">
              <input className="db-input" type="password" value={draft.password} onChange={(event) => onChange({ ...draft, password: event.currentTarget.value })} />
            </Field>
          </div>
        </>
      );
    case "azuresql":
      return (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Field label="Server">
              <input
                className="db-input"
                value={draft.server}
                onChange={(event) => onChange({ ...draft, server: event.currentTarget.value })}
                placeholder="my-server.database.windows.net"
              />
            </Field>
            <Field label="Port">
              <input
                className="db-input"
                type="number"
                value={draft.port}
                onChange={(event) => onChange({ ...draft, port: Number(event.currentTarget.value) || 1433 })}
              />
            </Field>
            <Field label="Database">
              <input
                className="db-input"
                value={draft.database}
                onChange={(event) => onChange({ ...draft, database: event.currentTarget.value })}
                placeholder="appdb"
              />
            </Field>
            <Field label="Encryption">
              <select
                className="db-input"
                value={draft.encrypt ? "true" : "false"}
                onChange={(event) => onChange({ ...draft, encrypt: event.currentTarget.value === "true" })}
              >
                <option value="true">Required</option>
                <option value="false">Login only</option>
              </select>
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Field label="Login type">
              <select
                className="db-input"
                value={draft.auth.mode}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    auth: makeAzureSqlAuth(
                      parseAzureSqlAuthMode(event.currentTarget.value),
                    ),
                  })
                }
              >
                <option value="sql">SQL login</option>
                <option value="entraDeveloper">Microsoft Entra: developer tools</option>
                <option value="entraServicePrincipal">Microsoft Entra: service principal</option>
                <option value="entraManagedIdentity">Microsoft Entra: managed identity</option>
              </select>
            </Field>
            <Field label="Trust server certificate">
              <select
                className="db-input"
                value={draft.trustServerCertificate ? "true" : "false"}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    trustServerCertificate: event.currentTarget.value === "true",
                  })
                }
              >
                <option value="false">Validate</option>
                <option value="true">Trust any cert</option>
              </select>
            </Field>
            <Field label="Schema browser">
              <select
                className="db-input"
                value={draft.schemaVisibility}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    schemaVisibility:
                      parseAzureSqlSchemaVisibility(event.currentTarget.value),
                  })
                }
              >
                <option value="dboOnly">Show `dbo` only</option>
                <option value="all">Show all user schemas</option>
              </select>
            </Field>
          </div>
          <div className="db-panel-muted rounded-2xl border p-4 text-sm db-text-secondary">
            Azure SQL connections default to the `dbo` schema in the database schemas window.
            Switch this to all schemas only when you need to browse additional
            database objects.
          </div>
          <AzureSqlAuthFields
            auth={draft.auth}
            onChange={(auth) => onChange({ ...draft, auth })}
          />
        </>
      );
  }
}

export function DatabaseKindSelect({
  value,
  onChange,
}: {
  value: DatabaseKind;
  onChange: (kind: DatabaseKind) => void;
}) {
  return (
    <Field label="Database type">
      <select
        className="db-input"
        value={value}
        onChange={(event) => {
          const valid: DatabaseKind[] = ["postgresql", "mysql", "sqlite", "mongodb", "neo4j", "azuresql"];
          const kind = valid.includes(event.currentTarget.value as DatabaseKind)
            ? (event.currentTarget.value as DatabaseKind)
            : "postgresql";
          onChange(kind);
        }}
      >
        {(["postgresql", "mysql", "sqlite", "mongodb", "neo4j", "azuresql"] as DatabaseKind[]).map((kind) => (
          <option key={kind} value={kind}>
            {databaseLabel(kind)}
          </option>
        ))}
      </select>
    </Field>
  );
}
