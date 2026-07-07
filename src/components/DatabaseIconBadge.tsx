import type { IconType } from "react-icons";
import { SiMongodb, SiMysql, SiNeo4J, SiPostgresql, SiSqlite } from "react-icons/si";
import { VscAzure } from "react-icons/vsc";

import { databaseLabel } from "../lib/query";
import type { DatabaseKind } from "../types";

export const databaseIcons: Record<DatabaseKind, IconType> = {
  postgresql: SiPostgresql,
  mysql: SiMysql,
  sqlite: SiSqlite,
  mongodb: SiMongodb,
  neo4j: SiNeo4J,
  azuresql: VscAzure,
};

export function getDatabaseIcon(kind: DatabaseKind) {
  return databaseIcons[kind];
}

export function DatabaseIconBadge({
  kind,
  className = "db-badge hidden h-6 w-6 shrink-0 items-center justify-center rounded-full p-0 md:inline-flex",
  iconClassName = "h-3.5 w-3.5",
  decorative = false,
}: {
  kind: DatabaseKind;
  className?: string;
  iconClassName?: string;
  decorative?: boolean;
}) {
  const Icon = getDatabaseIcon(kind);
  const label = databaseLabel(kind);

  return (
    <span
      className={className}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": label, title: label })}
    >
      <Icon className={iconClassName} aria-hidden="true" focusable="false" />
    </span>
  );
}
