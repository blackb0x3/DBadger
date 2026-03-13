use std::{path::Path, time::Instant};

use anyhow::{Context, Result};
use async_trait::async_trait;
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use serde_json::{Map, Value};
use sqlx::{
    any::AnyPoolOptions,
    AnyPool, Column, Executor, Row, TypeInfo,
};
use sqlx_core::any::AnyValueKind;

use super::{
    build_columns, bundle_execution_result, init_sql_drivers, query_log_entry,
    sanitize_sql_identifier, schema_node, split_sql_statements, table_result_set,
    DatabaseAdapter, QueryExecutionResult, SchemaNode, SqlResultColumn,
};

pub(crate) enum SqlDialect {
    PostgreSql,
    Sqlite,
}

pub(crate) enum SqlConnectionData {
    PostgreSql {
        host: String,
        port: u16,
        database: String,
        username: String,
        password: String,
        ssl: bool,
    },
    Sqlite {
        file_path: String,
    },
}

pub(crate) struct SqlAdapter {
    #[allow(dead_code)]
    pub(crate) name: String,
    pub(crate) data: SqlConnectionData,
    pub(crate) dialect: SqlDialect,
}

#[async_trait]
impl DatabaseAdapter for SqlAdapter {
    async fn test_connection(&self) -> Result<String> {
        let pool = self.connect_sql(None).await?;
        sqlx::query("SELECT 1").execute(&pool).await?;
        Ok("Connection established successfully.".to_string())
    }

    async fn fetch_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>> {
        match self.dialect {
            SqlDialect::PostgreSql => self.fetch_postgres_schema(node).await,
            SqlDialect::Sqlite => self.fetch_sqlite_schema(node).await,
        }
    }

    async fn execute_query(&self, query: &str) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        let pool = self.connect_sql(None).await?;
        let mut conn = pool.acquire().await?;
        let statements = split_sql_statements(query);
        let mut result_sets = Vec::new();
        let mut logs = Vec::new();
        let mut result_index = 0usize;

        for (statement_index, statement) in statements.iter().enumerate() {
            let describe = (&mut *conn).describe(statement).await?;
            let columns = sql_result_columns(&describe);

            if !columns.is_empty() {
                let rows: Vec<sqlx::any::AnyRow> =
                    sqlx::query(statement).fetch_all(&mut *conn).await?;
                let payload = rows
                    .iter()
                    .map(|row| any_row_to_json(row, &columns))
                    .collect::<Vec<_>>();
                let row_count = payload.len();
                result_index += 1;
                result_sets.push(table_result_set(
                    format!("result-{result_index}"),
                    format!("Result {result_index}"),
                    columns,
                    payload,
                    if row_count == 0 {
                        Some("Query returned 0 rows.".to_string())
                    } else {
                        None
                    },
                ));
                logs.push(query_log_entry(
                    format!("log-statement-{}", statement_index + 1),
                    "info",
                    format!(
                        "Statement {} returned {} rows",
                        statement_index + 1,
                        row_count
                    ),
                    Some(statement.to_string()),
                    Some(statement_index + 1),
                ));
            } else {
                let result: sqlx::any::AnyQueryResult =
                    sqlx::query(statement).execute(&mut *conn).await?;
                logs.push(query_log_entry(
                    format!("log-statement-{}", statement_index + 1),
                    "success",
                    format!(
                        "Statement {} completed with {} rows affected",
                        statement_index + 1,
                        result.rows_affected()
                    ),
                    Some(statement.to_string()),
                    Some(statement_index + 1),
                ));
            }
        }

        Ok(bundle_execution_result(result_sets, logs, started_at))
    }
}

impl SqlAdapter {
    fn label(&self) -> &'static str {
        match self.dialect {
            SqlDialect::PostgreSql => "PostgreSQL",
            SqlDialect::Sqlite => "SQLite",
        }
    }

    async fn connect_sql(&self, database_override: Option<&str>) -> Result<AnyPool> {
        init_sql_drivers();

        let url = match &self.data {
            SqlConnectionData::PostgreSql {
                host,
                port,
                database,
                username,
                password,
                ssl,
            } => format!(
                "postgres://{}:{}@{}:{}/{}?sslmode={}",
                utf8_percent_encode(username, NON_ALPHANUMERIC),
                utf8_percent_encode(password, NON_ALPHANUMERIC),
                host,
                port,
                utf8_percent_encode(database_override.unwrap_or(database), NON_ALPHANUMERIC),
                if *ssl { "require" } else { "disable" }
            ),
            SqlConnectionData::Sqlite { file_path } => sqlite_url(file_path),
        };

        AnyPoolOptions::new()
            .max_connections(5)
            .connect(&url)
            .await
            .with_context(|| {
                format!("Failed to connect to {}", self.label())
            })
    }

    async fn fetch_postgres_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>> {
        match node {
            None => {
                let pool = self.connect_sql(None).await?;
                let rows: Vec<sqlx::any::AnyRow> = sqlx::query(
                    "SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname",
                )
                .fetch_all(&pool)
                .await?;

                Ok(rows
                    .into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let database_name = row.try_get::<String, _>("datname").unwrap_or_default();
                        schema_node(
                            "database",
                            &database_name,
                            vec![database_name.clone()],
                            false,
                        )
                    })
                    .collect())
            }
            Some(node) if node.kind == "database" => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing database node path for PostgreSQL schema fetch.")?;
                let pool = self.connect_sql(Some(database_name)).await?;
                let rows: Vec<sqlx::any::AnyRow> = sqlx::query(
                    "SELECT schema_name FROM information_schema.schemata
                     WHERE schema_name NOT IN ('pg_catalog', 'information_schema')
                     ORDER BY schema_name",
                )
                .fetch_all(&pool)
                .await?;

                Ok(rows
                    .into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let schema_name =
                            row.try_get::<String, _>("schema_name").unwrap_or_default();
                        schema_node(
                            "schema",
                            &schema_name,
                            vec![database_name.clone(), schema_name.clone()],
                            false,
                        )
                    })
                    .collect())
            }
            Some(node) if node.kind == "schema" => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing database name in schema node path.")?;
                let schema_name = node
                    .path
                    .get(1)
                    .context("Missing schema name in schema node path.")?;
                let pool = self.connect_sql(Some(database_name)).await?;
                let rows: Vec<sqlx::any::AnyRow> = sqlx::query(
                    "SELECT table_name AS name,
                            CASE WHEN table_type = 'VIEW' THEN 'view' ELSE 'table' END AS kind
                     FROM information_schema.tables
                     WHERE table_schema = $1
                     UNION ALL
                     SELECT routine_name AS name, 'function' AS kind
                     FROM information_schema.routines
                     WHERE routine_schema = $1
                     ORDER BY kind, name",
                )
                .bind(schema_name)
                .fetch_all(&pool)
                .await?;

                Ok(rows
                    .into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let name = row.try_get::<String, _>("name").unwrap_or_default();
                        let kind = row
                            .try_get::<String, _>("kind")
                            .unwrap_or_else(|_| "table".to_string());
                        schema_node(
                            &kind,
                            &name,
                            vec![database_name.clone(), schema_name.clone(), name.clone()],
                            true,
                        )
                    })
                    .collect())
            }
            Some(_) => Ok(vec![]),
        }
    }

    async fn fetch_sqlite_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>> {
        let file_label = match &self.data {
            SqlConnectionData::Sqlite { file_path } if file_path == ":memory:" => {
                "memory".to_string()
            }
            SqlConnectionData::Sqlite { file_path } => Path::new(file_path)
                .file_name()
                .and_then(|entry| entry.to_str())
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| file_path.clone()),
            _ => "sqlite".to_string(),
        };

        match node {
            None => Ok(vec![schema_node(
                "database",
                &file_label,
                vec![file_label.clone()],
                false,
            )]),
            Some(node) if node.kind == "database" => {
                let pool = self.connect_sql(None).await?;
                let rows: Vec<sqlx::any::AnyRow> =
                    sqlx::query("PRAGMA database_list").fetch_all(&pool).await?;

                Ok(rows
                    .into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let schema_name = row
                            .try_get::<String, _>("name")
                            .unwrap_or_else(|_| "main".to_string());
                        schema_node(
                            "schema",
                            &schema_name,
                            vec![node.path[0].clone(), schema_name.clone()],
                            false,
                        )
                    })
                    .collect())
            }
            Some(node) if node.kind == "schema" => {
                let pool = self.connect_sql(None).await?;
                let schema_name = node
                    .path
                    .get(1)
                    .context("Missing SQLite schema name in path.")?;
                let statement = format!(
                    "SELECT name, type FROM {}.sqlite_schema
                     WHERE type IN ('table', 'view')
                     AND name NOT LIKE 'sqlite_%'
                     ORDER BY type, name",
                    sanitize_sql_identifier(schema_name)
                );
                let rows: Vec<sqlx::any::AnyRow> = sqlx::query(&statement).fetch_all(&pool).await?;

                Ok(rows
                    .into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let name = row.try_get::<String, _>("name").unwrap_or_default();
                        let kind = row
                            .try_get::<String, _>("type")
                            .unwrap_or_else(|_| "table".to_string());
                        schema_node(
                            &kind,
                            &name,
                            vec![node.path[0].clone(), schema_name.clone(), name.clone()],
                            true,
                        )
                    })
                    .collect())
            }
            Some(_) => Ok(vec![]),
        }
    }
}

fn sql_result_columns(describe: &sqlx::Describe<sqlx::Any>) -> Vec<SqlResultColumn> {
    build_columns(describe.columns().iter().enumerate().map(|(index, column)| {
        let base_name = if column.name().is_empty() {
            format!("column_{}", index + 1)
        } else {
            column.name().to_string()
        };
        (base_name, column.type_info().name().to_string(), describe.nullable(index))
    }))
}

fn any_row_to_json(row: &sqlx::any::AnyRow, columns: &[SqlResultColumn]) -> Map<String, Value> {
    let mut map = Map::new();

    for (index, column) in row.columns().iter().enumerate() {
        let value = match &row.values[index].kind {
            AnyValueKind::Null(_) => Value::Null,
            AnyValueKind::Bool(value) => Value::Bool(*value),
            AnyValueKind::SmallInt(value) => Value::from(*value),
            AnyValueKind::Integer(value) => Value::from(*value),
            AnyValueKind::BigInt(value) => Value::from(*value),
            AnyValueKind::Real(value) => Value::from(*value as f64),
            AnyValueKind::Double(value) => Value::from(*value),
            AnyValueKind::Text(value) => Value::String(value.to_string()),
            AnyValueKind::Blob(value) => Value::String(format!("binary({} bytes)", value.len())),
            _ => Value::Null,
        };
        let key = columns
            .get(index)
            .map(|entry| entry.key.clone())
            .unwrap_or_else(|| column.name().to_string());
        map.insert(key, value);
    }

    map
}

fn sqlite_url(file_path: &str) -> String {
    if file_path == ":memory:" {
        "sqlite::memory:".to_string()
    } else if file_path.starts_with('/') {
        format!("sqlite://{file_path}")
    } else {
        format!("sqlite:///{file_path}")
    }
}
