use std::{collections::HashMap, path::Path, sync::Mutex, time::Instant};

use anyhow::{anyhow, Context, Result};
use async_trait::async_trait;
use futures::TryStreamExt;
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use serde_json::{Map, Value};
use sqlx::{any::AnyPoolOptions, AnyPool, Column, Executor, Row, TypeInfo};

static SQL_POOL_CACHE: std::sync::LazyLock<Mutex<HashMap<String, AnyPool>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

use super::{
    build_columns, bundle_execution_result, extract_result_labels, init_sql_drivers,
    query_log_entry, sanitize_sql_identifier, schema_node, schema_node_with_meta,
    split_sql_statements, table_result_set, DatabaseAdapter, MySqlSslMode, QueryExecutionResult,
    QueryParameterValue, QueryParameters, SchemaNode, SchemaNodeKind, SqlResultColumn,
};

pub(crate) enum SqlDialect {
    PostgreSql,
    MySql,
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
    MySql {
        host: String,
        port: u16,
        database: String,
        username: String,
        password: String,
        ssl_mode: MySqlSslMode,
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
            SqlDialect::MySql => self.fetch_mysql_schema(node).await,
            SqlDialect::Sqlite => self.fetch_sqlite_schema(node).await,
        }
    }

    async fn execute_query(
        &self,
        query: &str,
        row_limit: Option<usize>,
        parameters: &QueryParameters,
    ) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        validate_sql_parameters(self.label(), parameters)?;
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
                let query = bind_sql_parameters(sqlx::query(statement), parameters, self.label())?;
                let mut stream = query.fetch(&mut *conn);
                let mut payload: Vec<_> = Vec::new();
                let mut limited = false;
                while let Some(row) = stream.try_next().await? {
                    if payload.len() >= limit {
                        limited = true;
                        break;
                    }
                    payload.push(any_row_to_json(&row, &columns));
                }
                drop(stream);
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
                    } else if limited {
                        Some(format!("Row limit of {} applied.", limit))
                    } else {
                        None
                    },
                ));
                logs.push(query_log_entry(
                    format!("log-statement-{}", statement_index + 1),
                    "info",
                    format!(
                        "Statement {} returned {} row{}{}",
                        statement_index + 1,
                        row_count,
                        if row_count == 1 { "" } else { "s" },
                        if limited { " (row limit applied)" } else { "" },
                    ),
                    None,
                    Some(statement_index + 1),
                ));
            } else {
                let result: sqlx::any::AnyQueryResult =
                    bind_sql_parameters(sqlx::query(statement), parameters, self.label())?
                        .execute(&mut *conn)
                        .await?;
                logs.push(query_log_entry(
                    format!("log-statement-{}", statement_index + 1),
                    "success",
                    format!(
                        "Statement {} completed with {} rows affected",
                        statement_index + 1,
                        result.rows_affected()
                    ),
                    None,
                    Some(statement_index + 1),
                ));
            }
        }

        Ok(bundle_execution_result(result_sets, logs, started_at))
    }
}

fn validate_sql_parameters(adapter_label: &str, parameters: &QueryParameters) -> Result<()> {
    if !parameters.named.is_empty() {
        return Err(anyhow!(
            "{adapter_label} query execution accepts positional parameters only."
        ));
    }

    for (index, parameter) in parameters.positional.iter().enumerate() {
        if matches!(parameter, QueryParameterValue::Json { .. }) {
            return Err(anyhow!(
                "{adapter_label} parameter {} has unsupported type json.",
                index + 1
            ));
        }
    }

    Ok(())
}

fn bind_sql_parameters<'q>(
    mut query: sqlx::query::Query<'q, sqlx::Any, sqlx::any::AnyArguments<'q>>,
    parameters: &'q QueryParameters,
    adapter_label: &str,
) -> Result<sqlx::query::Query<'q, sqlx::Any, sqlx::any::AnyArguments<'q>>> {
    for (index, parameter) in parameters.positional.iter().enumerate() {
        query = match parameter {
            QueryParameterValue::Null => query.bind(Option::<String>::None),
            QueryParameterValue::Boolean { value } => query.bind(*value),
            QueryParameterValue::Integer { value } => query.bind(*value),
            QueryParameterValue::Float { value } => query.bind(*value),
            QueryParameterValue::String { value } => query.bind(value.as_str()),
            QueryParameterValue::Json { .. } => {
                return Err(anyhow!(
                    "{adapter_label} parameter {} has unsupported type json.",
                    index + 1
                ));
            }
        };
    }

    Ok(query)
}

impl SqlAdapter {
    fn label(&self) -> &'static str {
        match self.dialect {
            SqlDialect::PostgreSql => "PostgreSQL",
            SqlDialect::MySql => "MySQL / MariaDB",
            SqlDialect::Sqlite => "SQLite",
        }
    }

    async fn connect_sql(&self, database_override: Option<&str>) -> Result<AnyPool> {
        init_sql_drivers();

        let cache_key = match database_override {
            Some(db) => format!("{}:{}", self.id, db),
            None => self.id.clone(),
        };

        if let Some(pool) = SQL_POOL_CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&cache_key)
            .cloned()
        {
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
            SqlConnectionData::MySql {
                host,
                port,
                database,
                username,
                password,
                ssl_mode,
            } => mysql_url(
                host,
                *port,
                database_override.unwrap_or(database),
                username,
                password,
                *ssl_mode,
            ),
            SqlConnectionData::Sqlite { file_path } => sqlite_url(file_path),
        };

        let pool = AnyPoolOptions::new()
            .max_connections(5)
            .connect(&url)
            .await
            .with_context(|| format!("Failed to connect to {}", self.label()))?;

        SQL_POOL_CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(cache_key, pool.clone());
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

                rows.into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let database_name: String = row
                            .try_get("datname")
                            .context("Failed to decode 'datname' column from pg_database.")?;
                        Ok(schema_node(
                            SchemaNodeKind::Database,
                            &database_name,
                            vec![database_name.clone()],
                            false,
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
            }
            Some(node) if node.kind == SchemaNodeKind::Database => {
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

                rows
                    .into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let schema_name: String = row.try_get("schema_name").context(
                            "Failed to decode 'schema_name' column from information_schema.schemata.",
                        )?;
                        Ok(schema_node(
                            SchemaNodeKind::Schema,
                            &schema_name,
                            vec![database_name.clone(), schema_name.clone()],
                            false,
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
            }
            Some(node) if node.kind == SchemaNodeKind::Schema => {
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

                rows.into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let name: String = row.try_get("name").context(
                            "Failed to decode 'name' column from PostgreSQL schema object list.",
                        )?;
                        let kind_str: String = row.try_get("kind").context(
                            "Failed to decode 'kind' column from PostgreSQL schema object list.",
                        )?;
                        let kind = SchemaNodeKind::from(kind_str.as_str());
                        let leaf = !matches!(kind, SchemaNodeKind::Table | SchemaNodeKind::View);
                        Ok(schema_node(
                            kind,
                            &name,
                            vec![database_name.clone(), schema_name.clone(), name.clone()],
                            leaf,
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
            }
            Some(node) if matches!(node.kind, SchemaNodeKind::Table | SchemaNodeKind::View) => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing database name in PostgreSQL object node path.")?;
                let schema_name = node
                    .path
                    .get(1)
                    .context("Missing schema name in PostgreSQL object node path.")?;
                let object_name = node
                    .path
                    .get(2)
                    .context("Missing object name in PostgreSQL object node path.")?;
                let pool = self.connect_sql(Some(database_name)).await?;
                let rows: Vec<sqlx::any::AnyRow> = sqlx::query(
                    "SELECT column_name, data_type, is_nullable
                     FROM information_schema.columns
                     WHERE table_schema = $1 AND table_name = $2
                     ORDER BY ordinal_position",
                )
                .bind(schema_name)
                .bind(object_name)
                .fetch_all(&pool)
                .await?;

                rows.into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let name: String = row.try_get("column_name").context(
                            "Failed to decode 'column_name' column from PostgreSQL columns.",
                        )?;
                        let data_type: String = row.try_get("data_type").context(
                            "Failed to decode 'data_type' column from PostgreSQL columns.",
                        )?;
                        let is_nullable: String = row.try_get("is_nullable").context(
                            "Failed to decode 'is_nullable' column from PostgreSQL columns.",
                        )?;
                        Ok(column_schema_node(
                            &name,
                            vec![
                                database_name.clone(),
                                schema_name.clone(),
                                object_name.clone(),
                                name.clone(),
                            ],
                            Some(data_type),
                            Some(is_nullable == "YES"),
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
            }
            Some(_) => Ok(vec![]),
        }
    }

    async fn fetch_mysql_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>> {
        match node {
            None => {
                let pool = self.connect_sql(None).await?;
                let rows: Vec<sqlx::any::AnyRow> = sqlx::query(
                    "SELECT schema_name AS schema_name
                     FROM information_schema.schemata
                     WHERE schema_name NOT IN ('information_schema', 'mysql', 'performance_schema', 'sys')
                     ORDER BY schema_name",
                )
                .fetch_all(&pool)
                .await?;

                rows.into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let database_name: String = row.try_get("schema_name").context(
                            "Failed to decode 'schema_name' column from MySQL schemata.",
                        )?;
                        Ok(schema_node(
                            SchemaNodeKind::Database,
                            &database_name,
                            vec![database_name.clone()],
                            false,
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
            }
            Some(node) if node.kind == SchemaNodeKind::Database => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing database node path for MySQL schema fetch.")?;
                let pool = self.connect_sql(Some(database_name)).await?;
                let rows: Vec<sqlx::any::AnyRow> = sqlx::query(
                    "SELECT table_name AS name,
                            CASE WHEN table_type = 'VIEW' THEN 'view' ELSE 'table' END AS kind
                     FROM information_schema.tables
                     WHERE table_schema = ?
                     UNION ALL
                     SELECT routine_name AS name,
                            CASE WHEN routine_type = 'PROCEDURE' THEN 'procedure' ELSE 'function' END AS kind
                     FROM information_schema.routines
                     WHERE routine_schema = ?
                     ORDER BY kind, name",
                )
                .bind(database_name)
                .bind(database_name)
                .fetch_all(&pool)
                .await?;

                rows.into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let name: String = row
                            .try_get("name")
                            .context("Failed to decode 'name' column from MySQL object list.")?;
                        let kind_str: String = row
                            .try_get("kind")
                            .context("Failed to decode 'kind' column from MySQL object list.")?;
                        let kind = SchemaNodeKind::from(kind_str.as_str());
                        let leaf = !matches!(kind, SchemaNodeKind::Table | SchemaNodeKind::View);
                        Ok(schema_node(
                            kind,
                            &name,
                            vec![database_name.clone(), name.clone()],
                            leaf,
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
            }
            Some(node) if matches!(node.kind, SchemaNodeKind::Table | SchemaNodeKind::View) => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing database name in MySQL object node path.")?;
                let object_name = node
                    .path
                    .get(1)
                    .context("Missing object name in MySQL object node path.")?;
                let pool = self.connect_sql(Some(database_name)).await?;
                let rows: Vec<sqlx::any::AnyRow> = sqlx::query(
                    "SELECT column_name AS column_name,
                            column_type AS data_type,
                            is_nullable AS is_nullable
                     FROM information_schema.columns
                     WHERE table_schema = ? AND table_name = ?
                     ORDER BY ordinal_position",
                )
                .bind(database_name)
                .bind(object_name)
                .fetch_all(&pool)
                .await?;

                rows.into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let name: String = row
                            .try_get("column_name")
                            .context("Failed to decode 'column_name' column from MySQL columns.")?;
                        let data_type: String = row
                            .try_get("data_type")
                            .context("Failed to decode 'data_type' column from MySQL columns.")?;
                        let is_nullable: String = row
                            .try_get("is_nullable")
                            .context("Failed to decode 'is_nullable' column from MySQL columns.")?;
                        Ok(column_schema_node(
                            &name,
                            vec![database_name.clone(), object_name.clone(), name.clone()],
                            Some(data_type),
                            Some(is_nullable == "YES"),
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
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
                SchemaNodeKind::Database,
                &file_label,
                vec![file_label.clone()],
                false,
            )]),
            Some(node) if node.kind == SchemaNodeKind::Database => {
                let database_label = node
                    .path
                    .first()
                    .context("Missing SQLite database node path.")?
                    .clone();
                let pool = self.connect_sql(None).await?;
                let rows: Vec<sqlx::any::AnyRow> =
                    sqlx::query("PRAGMA database_list").fetch_all(&pool).await?;

                rows.into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let schema_name: String = row.try_get("name").context(
                            "Failed to decode 'name' column from SQLite PRAGMA database_list.",
                        )?;
                        Ok(schema_node(
                            SchemaNodeKind::Schema,
                            &schema_name,
                            vec![database_label.clone(), schema_name.clone()],
                            false,
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
            }
            Some(node) if node.kind == SchemaNodeKind::Schema => {
                let pool = self.connect_sql(None).await?;
                let database_label = node
                    .path
                    .first()
                    .context("Missing SQLite database node path.")?
                    .clone();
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

                rows.into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let name: String = row
                            .try_get("name")
                            .context("Failed to decode 'name' column from SQLite sqlite_schema.")?;
                        let kind_str: String = row
                            .try_get("type")
                            .context("Failed to decode 'type' column from SQLite sqlite_schema.")?;
                        let kind = SchemaNodeKind::from(kind_str.as_str());
                        Ok(schema_node(
                            kind,
                            &name,
                            vec![database_label.clone(), schema_name.clone(), name.clone()],
                            false,
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
            }
            Some(node) if matches!(node.kind, SchemaNodeKind::Table | SchemaNodeKind::View) => {
                let pool = self.connect_sql(None).await?;
                let database_label = node
                    .path
                    .first()
                    .context("Missing SQLite database node path.")?
                    .clone();
                let schema_name = node
                    .path
                    .get(1)
                    .context("Missing SQLite schema name in object path.")?;
                let object_name = node
                    .path
                    .get(2)
                    .context("Missing SQLite object name in path.")?;
                let statement = format!(
                    "PRAGMA {}.table_info({})",
                    sanitize_sql_identifier(schema_name),
                    sanitize_sql_identifier(object_name)
                );
                let rows: Vec<sqlx::any::AnyRow> = sqlx::query(&statement).fetch_all(&pool).await?;

                rows.into_iter()
                    .map(|row: sqlx::any::AnyRow| {
                        let name: String = row
                            .try_get("name")
                            .context("Failed to decode 'name' column from SQLite table_info.")?;
                        let data_type: String = row
                            .try_get("type")
                            .context("Failed to decode 'type' column from SQLite table_info.")?;
                        let not_null: i64 = row
                            .try_get("notnull")
                            .context("Failed to decode 'notnull' column from SQLite table_info.")?;
                        Ok(column_schema_node(
                            &name,
                            vec![
                                database_label.clone(),
                                schema_name.clone(),
                                object_name.clone(),
                                name.clone(),
                            ],
                            if data_type.is_empty() {
                                None
                            } else {
                                Some(data_type)
                            },
                            Some(not_null == 0),
                        ))
                    })
                    .collect::<Result<Vec<_>>>()
            }
            Some(_) => Ok(vec![]),
        }
    }
}

fn column_schema_node(
    name: &str,
    path: Vec<String>,
    data_type: Option<String>,
    nullable: Option<bool>,
) -> SchemaNode {
    let mut meta = HashMap::new();
    if let Some(data_type) = data_type {
        meta.insert("dataType".to_string(), data_type);
    }
    if let Some(nullable) = nullable {
        meta.insert("nullable".to_string(), nullable.to_string());
    }

    schema_node_with_meta(
        SchemaNodeKind::Column,
        name,
        path,
        true,
        if meta.is_empty() { None } else { Some(meta) },
    )
}

fn sql_result_columns(describe: &sqlx::Describe<sqlx::Any>) -> Vec<SqlResultColumn> {
    build_columns(
        describe
            .columns()
            .iter()
            .enumerate()
            .map(|(index, column)| {
                let base_name = if column.name().is_empty() {
                    format!("column_{}", index + 1)
                } else {
                    column.name().to_string()
                };
                (
                    base_name,
                    column.type_info().name().to_string(),
                    describe.nullable(index),
                )
            }),
    )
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
        return v.map(Value::from).unwrap_or(Value::Null);
    }
    if let Ok(v) = row.try_get::<Option<i32>, _>(index) {
        return v.map(Value::from).unwrap_or(Value::Null);
    }
    if let Ok(v) = row.try_get::<Option<i64>, _>(index) {
        return v.map(Value::from).unwrap_or(Value::Null);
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
        .unwrap_or_else(|e| e.into_inner())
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

fn mysql_url(
    host: &str,
    port: u16,
    database: &str,
    username: &str,
    password: &str,
    ssl_mode: MySqlSslMode,
) -> String {
    let credentials = if password.is_empty() {
        utf8_percent_encode(username, NON_ALPHANUMERIC).to_string()
    } else {
        format!(
            "{}:{}",
            utf8_percent_encode(username, NON_ALPHANUMERIC),
            utf8_percent_encode(password, NON_ALPHANUMERIC),
        )
    };

    format!(
        "mysql://{}@{}:{}/{}?ssl-mode={}",
        credentials,
        host,
        port,
        utf8_percent_encode(database, NON_ALPHANUMERIC),
        mysql_ssl_mode_query_value(ssl_mode),
    )
}

fn mysql_ssl_mode_query_value(ssl_mode: MySqlSslMode) -> &'static str {
    match ssl_mode {
        MySqlSslMode::Disabled => "DISABLED",
        MySqlSslMode::Preferred => "PREFERRED",
        MySqlSslMode::Required => "REQUIRED",
    }
}

#[cfg(test)]
mod tests {
    use super::super::{build_columns, QueryResultSetData};
    use super::*;

    // -----------------------------------------------------------------
    // sqlite_url
    // -----------------------------------------------------------------

    #[test]
    fn sqlite_url_memory() {
        assert_eq!(sqlite_url(":memory:"), "sqlite::memory:");
    }

    #[test]
    fn sqlite_url_absolute_path() {
        assert_eq!(
            sqlite_url("/home/user/db.sqlite"),
            "sqlite:///home/user/db.sqlite"
        );
    }

    #[test]
    fn sqlite_url_relative_path() {
        assert_eq!(
            sqlite_url("relative/db.sqlite"),
            "sqlite:///relative/db.sqlite"
        );
    }

    #[test]
    fn mysql_url_encodes_credentials_database_and_ssl_mode() {
        assert_eq!(
            mysql_url(
                "localhost",
                3306,
                "app db",
                "user@example",
                "p@ss/word",
                MySqlSslMode::Required,
            ),
            "mysql://user%40example:p%40ss%2Fword@localhost:3306/app%20db?ssl-mode=REQUIRED",
        );
    }

    #[test]
    fn mysql_url_omits_empty_password() {
        assert_eq!(
            mysql_url(
                "mysql-rfam-public.ebi.ac.uk",
                4497,
                "Rfam",
                "rfamro",
                "",
                MySqlSslMode::Preferred,
            ),
            "mysql://rfamro@mysql-rfam-public.ebi.ac.uk:4497/Rfam?ssl-mode=PREFERRED",
        );
    }

    #[test]
    fn mysql_ssl_mode_query_values_match_sqlx_options() {
        assert_eq!(
            mysql_ssl_mode_query_value(MySqlSslMode::Disabled),
            "DISABLED"
        );
        assert_eq!(
            mysql_ssl_mode_query_value(MySqlSslMode::Preferred),
            "PREFERRED"
        );
        assert_eq!(
            mysql_ssl_mode_query_value(MySqlSslMode::Required),
            "REQUIRED"
        );
    }

    // -----------------------------------------------------------------
    // build_columns — duplicate key deduplication
    // -----------------------------------------------------------------

    #[test]
    fn build_columns_unique_names() {
        let cols = build_columns(vec![
            ("id".to_string(), "int4".to_string(), Some(false)),
            ("name".to_string(), "text".to_string(), Some(true)),
        ]);
        assert_eq!(cols[0].key, "id");
        assert_eq!(cols[1].key, "name");
    }

    #[test]
    fn build_columns_deduplicates_repeated_names() {
        let cols = build_columns(vec![
            ("value".to_string(), "int4".to_string(), None),
            ("value".to_string(), "text".to_string(), None),
            ("value".to_string(), "bool".to_string(), None),
        ]);
        assert_eq!(cols[0].key, "value");
        assert_eq!(cols[1].key, "value__2");
        assert_eq!(cols[2].key, "value__3");
        // Display name stays original
        assert!(cols.iter().all(|c| c.name == "value"));
    }

    #[test]
    fn column_schema_node_includes_type_and_nullability_metadata() {
        let node = column_schema_node(
            "email",
            vec![
                "app".to_string(),
                "public".to_string(),
                "users".to_string(),
                "email".to_string(),
            ],
            Some("text".to_string()),
            Some(true),
        );

        assert_eq!(node.kind, SchemaNodeKind::Column);
        assert_eq!(node.label, "email");
        assert!(node.leaf);
        assert_eq!(
            node.meta
                .as_ref()
                .and_then(|meta| meta.get("dataType").map(String::as_str)),
            Some("text")
        );
        assert_eq!(
            node.meta
                .as_ref()
                .and_then(|meta| meta.get("nullable").map(String::as_str)),
            Some("true")
        );
    }

    #[tokio::test]
    async fn sqlite_execute_query_binds_positional_parameters() {
        let adapter = SqlAdapter {
            id: "sqlite-bind-test".to_string(),
            data: SqlConnectionData::Sqlite {
                file_path: ":memory:".to_string(),
            },
            dialect: SqlDialect::Sqlite,
        };
        let parameters = QueryParameters {
            positional: vec![
                QueryParameterValue::Integer { value: 42 },
                QueryParameterValue::String {
                    value: "Ada".to_string(),
                },
                QueryParameterValue::Boolean { value: true },
            ],
            named: HashMap::new(),
        };

        let result = adapter
            .execute_query(
                "SELECT ?1 AS id, ?2 AS name, ?3 AS active",
                None,
                &parameters,
            )
            .await;
        assert!(result.is_ok());
        let result = match result {
            Ok(result) => result,
            Err(error) => panic!("query should execute: {error:#}"),
        };

        assert_eq!(result.result_sets.len(), 1);
        assert_eq!(result.logs[0].message, None);
        let row = match &result.result_sets[0].result {
            QueryResultSetData::Table { rows, .. } => &rows[0],
            other => panic!("expected table result, got {other:?}"),
        };
        assert_eq!(row.get("id"), Some(&Value::from(42)));
        assert_eq!(row.get("name"), Some(&Value::from("Ada")));
        assert_eq!(row.get("active"), Some(&Value::from(1)));
    }

    #[tokio::test]
    async fn sqlite_execute_query_reuses_numbered_positional_parameters() {
        let adapter = SqlAdapter {
            id: "sqlite-repeat-bind-test".to_string(),
            data: SqlConnectionData::Sqlite {
                file_path: ":memory:".to_string(),
            },
            dialect: SqlDialect::Sqlite,
        };
        let parameters = QueryParameters {
            positional: vec![QueryParameterValue::Integer { value: 42 }],
            named: HashMap::new(),
        };

        let result = adapter
            .execute_query("SELECT ?1 AS id, ?1 AS parent_id", None, &parameters)
            .await;
        assert!(result.is_ok());
        let result = match result {
            Ok(result) => result,
            Err(error) => panic!("query should execute: {error:#}"),
        };

        let row = match &result.result_sets[0].result {
            QueryResultSetData::Table { rows, .. } => &rows[0],
            other => panic!("expected table result, got {other:?}"),
        };
        assert_eq!(row.get("id"), Some(&Value::from(42)));
        assert_eq!(row.get("parent_id"), Some(&Value::from(42)));
    }

    #[test]
    fn sql_parameters_reject_named_and_json_values() {
        let named = QueryParameters {
            positional: Vec::new(),
            named: HashMap::from([("id".to_string(), QueryParameterValue::Integer { value: 42 })]),
        };
        let named_error = validate_sql_parameters("SQLite", &named);
        assert!(named_error.is_err());
        let named_message = match named_error {
            Ok(()) => String::new(),
            Err(error) => format!("{error:#}"),
        };
        assert!(named_message.contains("positional parameters only"));

        let json = QueryParameters {
            positional: vec![QueryParameterValue::Json {
                value: Value::Object(Map::new()),
            }],
            named: HashMap::new(),
        };
        let json_error = validate_sql_parameters("SQLite", &json);
        assert!(json_error.is_err());
        let json_message = match json_error {
            Ok(()) => String::new(),
            Err(error) => format!("{error:#}"),
        };
        assert!(json_message.contains("unsupported type json"));
    }
}
