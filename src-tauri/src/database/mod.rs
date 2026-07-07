mod azure_sql;
mod mongo;
mod neo4j;
mod parsing;
mod sql;
pub(crate) mod types;

use std::{sync::OnceLock, time::Instant};

use anyhow::Result;
use async_trait::async_trait;
use serde_json::{Map, Value};
use sqlx::any::install_default_drivers;

use self::azure_sql::{invalidate_azure_sql_pool, AzureSqlAdapter};
use self::mongo::{invalidate_mongo_pool, MongoAdapter};
use self::neo4j::{invalidate_neo4j_pool, Neo4jAdapter};
pub(crate) use self::parsing::{extract_result_labels, split_sql_statements};
use self::sql::{invalidate_sql_pool, SqlAdapter, SqlDialect};

pub(crate) use types::safe_connection_metadata;
pub use types::{
    AzureSqlAuth, AzureSqlSchemaVisibility, CommandError, ConnectionConfig, ConnectionTestResult,
    GraphResultData, GraphResultEdge, GraphResultNode, MySqlSslMode, QueryExecutionResult,
    QueryLogEntry, QueryParameterValue, QueryParameters, QueryResultSet, QueryResultSetData,
    ResultSummary, SchemaNode, SchemaNodeKind, SqlResultColumn,
};

// ---------------------------------------------------------------------------
// Adapter trait
// ---------------------------------------------------------------------------

#[async_trait]
pub trait DatabaseAdapter: Send + Sync {
    async fn test_connection(&self) -> Result<String>;
    async fn fetch_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>>;
    async fn execute_query(
        &self,
        query: &str,
        row_limit: Option<usize>,
        parameters: &QueryParameters,
    ) -> Result<QueryExecutionResult>;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

pub fn adapter_for(connection: ConnectionConfig) -> Box<dyn DatabaseAdapter> {
    match connection {
        ConnectionConfig::PostgreSql {
            id,
            host,
            port,
            database,
            username,
            password,
            ssl,
            ..
        } => Box::new(SqlAdapter {
            id,
            data: sql::SqlConnectionData::PostgreSql {
                host,
                port,
                database,
                username,
                password,
                ssl,
            },
            dialect: SqlDialect::PostgreSql,
        }),
        ConnectionConfig::MySql {
            id,
            host,
            port,
            database,
            username,
            password,
            ssl_mode,
            ..
        } => Box::new(SqlAdapter {
            id,
            data: sql::SqlConnectionData::MySql {
                host,
                port,
                database,
                username,
                password,
                ssl_mode,
            },
            dialect: SqlDialect::MySql,
        }),
        ConnectionConfig::Sqlite { id, file_path, .. } => Box::new(SqlAdapter {
            id,
            data: sql::SqlConnectionData::Sqlite { file_path },
            dialect: SqlDialect::Sqlite,
        }),
        ConnectionConfig::MongoDb {
            id,
            connection_string,
            database,
            ..
        } => Box::new(MongoAdapter {
            id,
            connection_string,
            default_database: database,
        }),
        ConnectionConfig::Neo4j {
            id,
            uri,
            username,
            password,
            database,
            ..
        } => Box::new(Neo4jAdapter {
            id,
            uri,
            username,
            password,
            database,
        }),
        ConnectionConfig::AzureSql {
            id,
            server,
            port,
            database,
            encrypt,
            trust_server_certificate,
            schema_visibility,
            auth,
            ..
        } => Box::new(AzureSqlAdapter {
            id,
            server,
            port,
            database,
            encrypt,
            trust_server_certificate,
            schema_visibility,
            auth,
        }),
    }
}

pub fn invalidate_connection_pool(connection_id: &str) {
    invalidate_sql_pool(connection_id);
    invalidate_mongo_pool(connection_id);
    invalidate_neo4j_pool(connection_id);
    invalidate_azure_sql_pool(connection_id);
}

pub fn init_sql_drivers() {
    static DRIVERS: OnceLock<()> = OnceLock::new();
    DRIVERS.get_or_init(|| {
        install_default_drivers();
    });
}

// ---------------------------------------------------------------------------
// Builder helpers (used by adapter implementations)
// ---------------------------------------------------------------------------

pub(crate) fn sanitize_sql_identifier(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

pub(crate) fn schema_node(
    kind: SchemaNodeKind,
    label: &str,
    path: Vec<String>,
    leaf: bool,
) -> SchemaNode {
    schema_node_with_meta(kind, label, path, leaf, None)
}

pub(crate) fn schema_node_with_meta(
    kind: SchemaNodeKind,
    label: &str,
    path: Vec<String>,
    leaf: bool,
    meta: Option<std::collections::HashMap<String, String>>,
) -> SchemaNode {
    SchemaNode {
        id: path.join(":"),
        label: label.to_string(),
        kind,
        leaf,
        path,
        description: None,
        meta,
    }
}

pub(crate) fn build_columns(
    raw: impl IntoIterator<Item = (String, String, Option<bool>)>,
) -> Vec<SqlResultColumn> {
    let mut seen_names = std::collections::HashMap::new();
    raw.into_iter()
        .map(|(base_name, data_type, nullable)| {
            let occurrence = seen_names
                .entry(base_name.clone())
                .and_modify(|count| *count += 1)
                .or_insert(1);
            let key = if *occurrence == 1 {
                base_name.clone()
            } else {
                format!("{base_name}__{}", *occurrence)
            };
            SqlResultColumn {
                key,
                name: base_name,
                data_type,
                nullable,
            }
        })
        .collect()
}

pub(crate) fn elapsed_ms(started_at: Instant) -> u64 {
    started_at.elapsed().as_millis() as u64
}

pub(crate) fn single_execution_result(
    result: QueryResultSetData,
    started_at: Instant,
) -> QueryExecutionResult {
    QueryExecutionResult {
        result_sets: vec![QueryResultSet {
            id: "result-1".to_string(),
            label: "Results".to_string(),
            result,
        }],
        logs: vec![],
        execution_time_ms: elapsed_ms(started_at),
    }
}

pub(crate) fn bundle_execution_result(
    result_sets: Vec<QueryResultSet>,
    logs: Vec<QueryLogEntry>,
    started_at: Instant,
) -> QueryExecutionResult {
    QueryExecutionResult {
        result_sets,
        logs,
        execution_time_ms: elapsed_ms(started_at),
    }
}

pub(crate) fn table_result_set(
    id: String,
    label: String,
    columns: Vec<SqlResultColumn>,
    rows: Vec<Map<String, Value>>,
    message: Option<String>,
) -> QueryResultSet {
    let row_count = rows.len();

    QueryResultSet {
        id,
        label,
        result: QueryResultSetData::Table {
            columns,
            rows,
            row_count,
            message,
        },
    }
}

pub(crate) fn query_log_entry(
    id: impl Into<String>,
    tone: &str,
    title: impl Into<String>,
    message: Option<String>,
    statement_index: Option<usize>,
) -> QueryLogEntry {
    QueryLogEntry {
        id: id.into(),
        tone: tone.to_string(),
        title: title.into(),
        message,
        statement_index,
    }
}
