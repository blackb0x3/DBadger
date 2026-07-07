import { useEffect } from "react";
import type { IconType } from "react-icons";
import { SiMongodb, SiMysql, SiNeo4J, SiPostgresql, SiSqlite } from "react-icons/si";
import { VscAzure } from "react-icons/vsc";

import {
  databaseLabel,
  SUPPORTED_DATABASE_KINDS,
} from "../lib/query";
import type { ConnectionConfig, DatabaseKind } from "../types";

interface NewQueryTabDialogProps {
  open: boolean;
  connections: ConnectionConfig[];
  onSelectDatabaseKind: (kind: DatabaseKind) => void;
  onClose: () => void;
}

const databaseIcons: Record<DatabaseKind, IconType> = {
  postgresql: SiPostgresql,
  mysql: SiMysql,
  sqlite: SiSqlite,
  mongodb: SiMongodb,
  neo4j: SiNeo4J,
  azuresql: VscAzure,
};

export function NewQueryTabDialog({
  open,
  connections,
  onSelectDatabaseKind,
  onClose,
}: NewQueryTabDialogProps) {
  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <div className="db-overlay fixed inset-0 z-50 flex backdrop-blur-sm">
      <div
        className="db-panel m-auto w-[min(680px,94vw)] rounded-2xl border p-5 shadow-[var(--db-shadow-strong)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-query-tab-title"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="db-kicker text-xs font-semibold uppercase tracking-[0.22em]">
              Query Tab
            </p>
            <h2
              id="new-query-tab-title"
              className="db-text-primary mt-2 font-display text-2xl"
            >
              New Query Tab
            </h2>
          </div>
          <button
            type="button"
            className="db-button-secondary shrink-0"
            onClick={onClose}
          >
            Cancel
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {SUPPORTED_DATABASE_KINDS.map((kind) => {
            const matches = connections.filter((connection) => connection.kind === kind);
            const Icon = databaseIcons[kind];

            return (
              <button
                key={kind}
                type="button"
                className="db-choice-card flex min-h-24 items-start gap-3 rounded-lg p-4 text-left transition hover:text-[var(--db-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--db-accent)]"
                onClick={() => onSelectDatabaseKind(kind)}
              >
                <span
                  className="db-badge flex h-10 w-10 shrink-0 items-center justify-center rounded-full p-0"
                  aria-hidden="true"
                >
                  <Icon className="h-5 w-5" focusable="false" />
                </span>
                <span className="min-w-0">
                  <span className="db-text-primary block text-sm font-semibold">
                    {databaseLabel(kind)}
                  </span>
                  <span className="db-text-secondary mt-1 block text-sm">
                    {matches.length === 1
                      ? "1 saved connection"
                      : `${matches.length} saved connections`}
                  </span>
                  <span className="db-text-muted mt-1 block truncate text-xs">
                    {matches[0]?.name ?? "No saved connection"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
