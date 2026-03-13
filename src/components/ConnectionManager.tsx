import { type ReactNode, useEffect, useState } from "react";

import { databaseLabel } from "../lib/query";
import type {
  AppToast,
  AzureSqlAuth,
  AzureSqlSchemaVisibility,
  ConnectionConfig,
  ConnectionTestResult,
  DatabaseKind,
} from "../types";

interface ConnectionManagerProps {
  open: boolean;
  connections: ConnectionConfig[];
  onClose: () => void;
  onSave: (connection: ConnectionConfig) => Promise<void>;
  onDelete: (connectionId: string) => Promise<void>;
  onTest: (connection: ConnectionConfig) => Promise<ConnectionTestResult>;
  onNotify: (toast: Omit<AppToast, "id">) => void;
}

export function ConnectionManager({
  open,
  connections,
  onClose,
  onSave,
  onDelete,
  onTest,
  onNotify,
}: ConnectionManagerProps) {
  const [selectedId, setSelectedId] = useState<string>("new");
  const [draft, setDraft] = useState<ConnectionConfig>(makeDraft("postgresql"));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    if (selectedId === "new") {
      setDraft(makeDraft(draft.kind));
      return;
    }

    const connection = connections.find((entry) => entry.id === selectedId);
    if (connection) {
      setDraft(connection);
    }
  }, [connections, draft.kind, open, selectedId]);

  if (!open) {
    return null;
  }

  async function handleSave() {
    setSaving(true);
    try {
      await onSave(draft);
      setSelectedId(draft.id);
      onNotify({
        tone: "success",
        title: "Connection saved",
        message: `${draft.name || "Untitled connection"} is available in the workspace.`,
      });
    } catch (error) {
      onNotify({
        tone: "error",
        title: "Could not save connection",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (selectedId === "new") {
      setDraft(makeDraft(draft.kind));
      return;
    }

    setSaving(true);
    try {
      const deletedName = draft.name || "Untitled connection";
      await onDelete(selectedId);
      setSelectedId("new");
      setDraft(makeDraft("postgresql"));
      onNotify({
        tone: "success",
        title: "Connection deleted",
        message: `${deletedName} was removed from local storage.`,
      });
    } catch (error) {
      onNotify({
        tone: "error",
        title: "Could not delete connection",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setSaving(true);
    try {
      const result = await onTest(draft);
      onNotify({
        tone: result.success ? "success" : "info",
        title: result.success ? "Connection test passed" : "Connection test finished",
        message: result.message,
      });
    } catch (error) {
      onNotify({
        tone: "error",
        title: "Connection test failed",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex bg-slate-950/80 backdrop-blur-sm">
      <div className="m-auto grid h-[88vh] w-[min(1100px,92vw)] grid-cols-[260px_minmax(0,1fr)] overflow-hidden rounded-[28px] border border-slate-800 bg-[#0c1321] shadow-[0_40px_120px_rgba(0,0,0,0.6)]">
        <aside className="border-r border-slate-800 bg-slate-950/80 p-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-500">
              Connections
            </h2>
            <button
              type="button"
              className="rounded-full border border-amber-300/30 px-3 py-1 text-xs text-amber-200 transition hover:border-amber-200"
              onClick={() => {
                setSelectedId("new");
                setDraft(makeDraft("postgresql"));
              }}
            >
              New
            </button>
          </div>
          <div className="space-y-2">
            {connections.map((connection) => (
              <button
                key={connection.id}
                type="button"
                className={`w-full rounded-2xl border px-3 py-3 text-left transition ${
                  selectedId === connection.id
                    ? "border-amber-300/60 bg-amber-400/10"
                    : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                }`}
                onClick={() => {
                  setSelectedId(connection.id);
                  setDraft(connection);
                }}
              >
                <div className="text-sm font-medium text-slate-100">{connection.name}</div>
                <div className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-500">
                  {databaseLabel(connection.kind)}
                </div>
              </button>
            ))}
          </div>
        </aside>
        <section className="flex min-h-0 flex-col">
          <header className="border-b border-slate-800 px-6 py-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl text-slate-50">
                  {selectedId === "new" ? "Create connection" : draft.name}
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Each database type keeps its own transport fields while sharing the same local JSON storage.
                </p>
              </div>
              <button
                type="button"
                className="rounded-full border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:border-slate-500 hover:text-white"
                onClick={onClose}
              >
                Close
              </button>
            </div>
          </header>
          <div className="grid min-h-0 flex-1 gap-6 overflow-auto px-6 py-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Display name">
                  <input
                    className="db-input"
                    value={draft.name}
                    onChange={(event) =>
                      setDraft({ ...draft, name: event.currentTarget.value })
                    }
                    placeholder="Local analytics"
                  />
                </Field>
                <Field label="Database type">
                  <select
                    className="db-input"
                    value={draft.kind}
                    onChange={(event) => {
                      const nextKind = parseDatabaseKind(event.currentTarget.value);
                      setDraft(makeDraft(nextKind, draft.id, draft.name));
                      setSelectedId("new");
                    }}
                  >
                    {(["postgresql", "sqlite", "mongodb", "neo4j", "azuresql"] as DatabaseKind[]).map((kind) => (
                      <option key={kind} value={kind}>
                        {databaseLabel(kind)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <ConnectionFields draft={draft} onChange={setDraft} />
            </div>
            <aside className="space-y-4 rounded-[24px] border border-slate-800 bg-slate-950/70 p-5">
              <h3 className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                Actions
              </h3>
              <button type="button" className="db-button-primary w-full" disabled={saving} onClick={handleSave}>
                Save connection
              </button>
              <button type="button" className="db-button-secondary w-full" disabled={saving} onClick={handleTest}>
                Test connection
              </button>
              <button type="button" className="db-button-danger w-full" disabled={saving} onClick={handleDelete}>
                Delete
              </button>
              <p className="text-sm leading-6 text-slate-400">
                Save, test, and delete feedback now appears as toasts so the
                form stays focused on connection details.
              </p>
            </aside>
          </div>
        </section>
      </div>
    </div>
  );
}

function ConnectionFields({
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
            <Field label="Schema navigator">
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
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-400">
            Azure SQL connections default to the `dbo` schema in the navigator.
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

function AzureSqlAuthFields({
  auth,
  onChange,
}: {
  auth: AzureSqlAuth;
  onChange: (auth: AzureSqlAuth) => void;
}) {
  switch (auth.mode) {
    case "sql":
      return (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Username">
            <input
              className="db-input"
              value={auth.username}
              onChange={(event) =>
                onChange({ ...auth, username: event.currentTarget.value })
              }
              placeholder="sqladmin"
            />
          </Field>
          <Field label="Password">
            <input
              className="db-input"
              type="password"
              value={auth.password}
              onChange={(event) =>
                onChange({ ...auth, password: event.currentTarget.value })
              }
            />
          </Field>
        </div>
      );
    case "entraDeveloper":
      return (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-400">
          Uses your local Microsoft Entra developer session. Sign in first with
          `az login` or `azd auth login`, then test or save the connection.
        </div>
      );
    case "entraServicePrincipal":
      return (
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Tenant ID">
            <input
              className="db-input"
              value={auth.tenantId}
              onChange={(event) =>
                onChange({ ...auth, tenantId: event.currentTarget.value })
              }
              placeholder="00000000-0000-0000-0000-000000000000"
            />
          </Field>
          <Field label="Client ID">
            <input
              className="db-input"
              value={auth.clientId}
              onChange={(event) =>
                onChange({ ...auth, clientId: event.currentTarget.value })
              }
              placeholder="00000000-0000-0000-0000-000000000000"
            />
          </Field>
          <Field label="Client Secret">
            <input
              className="db-input"
              type="password"
              value={auth.clientSecret}
              onChange={(event) =>
                onChange({ ...auth, clientSecret: event.currentTarget.value })
              }
            />
          </Field>
        </div>
      );
    case "entraManagedIdentity":
      return (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Client ID">
            <input
              className="db-input"
              value={auth.clientId ?? ""}
              onChange={(event) =>
                onChange({
                  ...auth,
                  clientId: event.currentTarget.value || undefined,
                })
              }
              placeholder="Optional for user-assigned identity"
            />
          </Field>
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-400">
            Uses the machine or app host identity. Leave client ID empty for a
            system-assigned managed identity.
          </div>
        </div>
      );
  }
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
        {label}
      </span>
      {children}
    </label>
  );
}

function makeDraft(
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

function makeAzureSqlAuth(mode: AzureSqlAuth["mode"]): AzureSqlAuth {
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

function parseDatabaseKind(value: string): DatabaseKind {
  const valid: DatabaseKind[] = ["postgresql", "sqlite", "mongodb", "neo4j", "azuresql"];
  return valid.includes(value as DatabaseKind) ? (value as DatabaseKind) : "postgresql";
}

function parseAzureSqlAuthMode(value: string): AzureSqlAuth["mode"] {
  const valid: AzureSqlAuth["mode"][] = ["sql", "entraDeveloper", "entraServicePrincipal", "entraManagedIdentity"];
  return valid.includes(value as AzureSqlAuth["mode"]) ? (value as AzureSqlAuth["mode"]) : "sql";
}

function parseAzureSqlSchemaVisibility(value: string): AzureSqlSchemaVisibility {
  return value === "all" ? "all" : "dboOnly";
}
