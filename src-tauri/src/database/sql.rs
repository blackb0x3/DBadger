use std::{collections::HashMap, path::Path, sync::Mutex, time::Instant};

use anyhow::{Context, Result};
use async_trait::async_trait;
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use serde_json::{Map, Value};
use sqlx::{
    any::AnyPoolOptions,
    AnyPool, Column, Executor, Row, TypeInfo,
};

static SQL_POOL_CACHE: std::sync::LazyLock<Mutex<HashMap<String, AnyPool>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

use super::{
    build_columns, bundle_execution_result, init_sql_drivers, query_log_entry,
    extract_result_labels, sanitize_sql_identifier, schema_node, split_sql_statements,
    table_result_set,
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
    pub(crate) id: String,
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

    async fn execute_query(&self, query: &str, row_limit: Option<usize>) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        let pool = self.connect_sql(None).await?;
        let mut conn = pool.acquire().await?;
        let statements = split_sql_statements(query);
        let result_labels = extract_result_labels(query);
        let mut result_sets = Vec::new();
        let mut logs = Vec::new();
        let mut result_index = 0usize;
        let limit = row_limit.unwrap_or(usize::MAX);

        for (statement_index, statement) in statements.iter().enumerate() {
            let describe = (&mut *conn).describe(statement).await?;
            let columns = sql_result_columns(&describe);

            if !columns.is_empty() {
                let rows: Vec<sqlx::any::AnyRow> =
                    sqlx::query(statement).fetch_all(&mut *conn).await?;
                let total_rows = rows.len();
                let payload = rows
                    .iter()
                    .take(limit)
                    .map(|row| any_row_to_json(row, &columns))
                    .collect::<Vec<_>>();
                let row_count = payload.len();
                let label = result_labels
                    .get(result_index)
                    .and_then(|l| l.clone())
                    .unwrap_or_else(|| format!("Result {}", result_index + 1));
                result_index += 1;
                result_sets.push(table_result_set(
                    format!("result-{result_index}"),
                    label,
                    columns,
                    payload,
                    if row_count == 0 {
                        Some("Query returned 0 rows.".to_string())
                    } else if total_rows > row_count {
                        Some(format!("Showing {} of {} rows (row limit applied).", row_count, total_rows))
                    } else {
                        None
                    },
                ));
                logs.push(query_log_entry(
                    format!("log-statement-{}", statement_index + 1),
                    "info",
                    format!(
                        "Statement {} returned {} rows{}",
                        statement_index + 1,
                        total_rows,
                        if total_rows > row_count { format!(" (truncated to {})", row_count) } else { String::new() }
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

        let cache_key = match database_override {
            Some(db) => format!("{}:{}", self.id, db),
            None => self.id.clone(),
        };

        if let Some(pool) = SQL_POOL_CACHE.lock().unwrap().get(&cache_key).cloned() {
            return Ok(pool);
        }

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

        let pool = AnyPoolOptions::new()
            .max_connections(5)
            .connect(&url)
            .await
            .with_context(|| {
                format!("Failed to connect to {}", self.label())
            })?;

        SQL_POOL_CACHE.lock().unwrap().insert(cache_key, pool.clone());
        Ok(pool)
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
        let value = decode_any_value(row, index);
        let key = columns
            .get(index)
            .map(|entry| entry.key.clone())
            .unwrap_or_else(|| column.name().to_string());
        map.insert(key, value);
    }

    map
}

/// Decode a single column value from an `AnyRow` using only the public sqlx API.
///
/// Attempts each supported type in order. For NULL values the first attempt
/// returns `Ok(None)` and we map that to `Value::Null`. For non-NULL values
/// only the matching type succeeds (`Ok(Some(v))`); mismatches return `Err`
/// and we fall through to the next candidate.
fn decode_any_value(row: &sqlx::any::AnyRow, index: usize) -> Value {
    if let Ok(v) = row.try_get::<Option<bool>, _>(index) {
        return v.map(Value::Bool).unwrap_or(Value::Null);
    }
    if let Ok(v) = row.try_get::<Option<i16>, _>(index) {
        return v.map(|n| Value::from(n)).unwrap_or(Value::Null);
    }
    if let Ok(v) = row.try_get::<Option<i32>, _>(index) {
        return v.map(|n| Value::from(n)).unwrap_or(Value::Null);
    }
    if let Ok(v) = row.try_get::<Option<i64>, _>(index) {
        return v.map(|n| Value::from(n)).unwrap_or(Value::Null);
    }
    if let Ok(v) = row.try_get::<Option<f32>, _>(index) {
        return v.map(|n| Value::from(n as f64)).unwrap_or(Value::Null);
    }
    if let Ok(v) = row.try_get::<Option<f64>, _>(index) {
        return v.map(Value::from).unwrap_or(Value::Null);
    }
    if let Ok(v) = row.try_get::<Option<Vec<u8>>, _>(index) {
        return v
            .map(|b| Value::String(format!("binary({} bytes)", b.len())))
            .unwrap_or(Value::Null);
    }
    row.try_get::<Option<String>, _>(index)
        .ok()
        .flatten()
        .map(Value::String)
        .unwrap_or(Value::Null)
}

pub(crate) fn invalidate_sql_pool(connection_id: &str) {
    SQL_POOL_CACHE
        .lock()
        .unwrap()
        .retain(|key, _| !key.starts_with(connection_id));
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
