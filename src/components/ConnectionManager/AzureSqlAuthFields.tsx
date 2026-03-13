import type { AzureSqlAuth } from "../../types";
import { Field } from "./Field";

export function AzureSqlAuthFields({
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
