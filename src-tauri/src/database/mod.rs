mod azure_sql;
mod mongo;
mod neo4j;
mod parsing;
mod sql;

use std::{collections::HashMap, sync::OnceLock, time::Instant};

use anyhow::Result;
use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sqlx::any::install_default_drivers;

use self::azure_sql::AzureSqlAdapter;
use self::mongo::{invalidate_mongo_pool, MongoAdapter};
use self::neo4j::{invalidate_neo4j_pool, Neo4jAdapter};
pub(crate) use self::parsing::{extract_result_labels, split_sql_statements};
use self::sql::{invalidate_sql_pool, SqlAdapter, SqlDialect};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum ConnectionConfig {
    #[serde(rename = "postgresql", rename_all = "camelCase")]
    PostgreSql {
        id: String,
        name: String,
        host: String,
        port: u16,
        database: String,
        username: String,
        password: String,
        ssl: bool,
    },
    #[serde(rename = "sqlite", rename_all = "camelCase")]
    Sqlite {
        id: String,
        name: String,
        file_path: String,
    },
    #[serde(rename = "mongodb", rename_all = "camelCase")]
    MongoDb {
        id: String,
        name: String,
        connection_string: String,
        database: Option<String>,
    },
    #[serde(rename = "neo4j", rename_all = "camelCase")]
    Neo4j {
        id: String,
        name: String,
        uri: String,
        username: String,
        password: String,
        database: Option<String>,
    },
    #[serde(rename = "azuresql", rename_all = "camelCase")]
    AzureSql {
        id: String,
        name: String,
        server: String,
        port: u16,
        database: String,
        encrypt: bool,
        trust_server_certificate: bool,
        #[serde(default = "default_azure_sql_schema_visibility")]
        schema_visibility: AzureSqlSchemaVisibility,
        auth: AzureSqlAuth,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum AzureSqlSchemaVisibility {
    #[default]
    DboOnly,
    All,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "camelCase")]
pub enum AzureSqlAuth {
    Sql {
        username: String,
        password: String,
    },
    EntraDeveloper,
    EntraServicePrincipal {
        tenant_id: String,
        client_id: String,
        client_secret: String,
    },
    EntraManagedIdentity {
        client_id: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchemaNode {
    pub id: String,
    pub label: String,
    pub kind: String,
    pub leaf: bool,
    pub path: Vec<String>,
    pub description: Option<String>,
    pub meta: Option<HashMap<String, String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandError {
    pub code: String,
    pub message: String,
}

impl CommandError {
    pub fn new(code: &str, error: anyhow::Error) -> Self {
        Self {
            code: code.to_string(),
            message: format!("{error:#}"),
        }
    }

    pub fn cancelled() -> Self {
        Self {
            code: "cancelled".to_string(),
            message: "Query cancelled.".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionTestResult {
    pub success: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultSummary {
    pub rows: Option<usize>,
    pub details: Option<Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SqlResultColumn {
    pub key: String,
    pub name: String,
    pub data_type: String,
    pub nullable: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphResultNode {
    pub id: String,
    pub labels: Vec<String>,
    pub properties: Map<String, Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphResultEdge {
    pub id: String,
    pub r#type: String,
    pub start_node_id: String,
    pub end_node_id: String,
    pub properties: Map<String, Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphResultData {
    pub nodes: Vec<GraphResultNode>,
    pub edges: Vec<GraphResultEdge>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryExecutionResult {
    pub result_sets: Vec<QueryResultSet>,
    pub logs: Vec<QueryLogEntry>,
    pub execution_time_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryResultSet {
    pub id: String,
    pub label: String,
    pub result: QueryResultSetData,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryLogEntry {
    pub id: String,
    pub tone: String,
    pub title: String,
    pub message: Option<String>,
    pub statement_index: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum QueryResultSetData {
    Table {
        columns: Vec<SqlResultColumn>,
        rows: Vec<Map<String, Value>>,
        row_count: usize,
        message: Option<String>,
    },
    Documents {
        documents: Vec<Value>,
        row_count: usize,
        summary: Option<ResultSummary>,
        graph: Option<GraphResultData>,
    },
    Message {
        message: String,
        summary: Option<ResultSummary>,
    },
}

#[async_trait]
pub trait DatabaseAdapter: Send + Sync {
    async fn test_connection(&self) -> Result<String>;
    async fn fetch_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>>;
    async fn execute_query(&self, query: &str, row_limit: Option<usize>) -> Result<QueryExecutionResult>;
}

pub fn adapter_for(connection: ConnectionConfig) -> Box<dyn DatabaseAdapter> {
    match connection {
        ConnectionConfig::PostgreSql { id, host, port, database, username, password, ssl, .. } => {
            Box::new(SqlAdapter {
                id,
                data: sql::SqlConnectionData::PostgreSql { host, port, database, username, password, ssl },
                dialect: SqlDialect::PostgreSql,
            })
        }
        ConnectionConfig::Sqlite { id, file_path, .. } => {
            Box::new(SqlAdapter {
                id,
                data: sql::SqlConnectionData::Sqlite { file_path },
                dialect: SqlDialect::Sqlite,
            })
        }
        ConnectionConfig::MongoDb { id, connection_string, database, .. } => {
            Box::new(MongoAdapter {
                id,
                connection_string,
                default_database: database,
            })
        }
        ConnectionConfig::Neo4j { id, uri, username, password, database, .. } => {
            Box::new(Neo4jAdapter { id, uri, username, password, database })
        }
        ConnectionConfig::AzureSql { id, server, port, database, encrypt, trust_server_certificate, schema_visibility, auth, .. } => {
            Box::new(AzureSqlAdapter { id, server, port, database, encrypt, trust_server_certificate, schema_visibility, auth })
        }
    }
}

pub fn invalidate_connection_pool(connection_id: &str) {
    invalidate_sql_pool(connection_id);
    invalidate_mongo_pool(connection_id);
    invalidate_neo4j_pool(connection_id);
}

pub fn init_sql_drivers() {
    static DRIVERS: OnceLock<()> = OnceLock::new();
    DRIVERS.get_or_init(|| {
        install_default_drivers();
    });
}

pub(crate) fn default_azure_sql_schema_visibility() -> AzureSqlSchemaVisibility {
    AzureSqlSchemaVisibility::DboOnly
}

pub(crate) fn sanitize_sql_identifier(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

pub(crate) fn schema_node(kind: &str, label: &str, path: Vec<String>, leaf: bool) -> SchemaNode {
    SchemaNode {
        id: path.join(":"),
        label: label.to_string(),
        kind: kind.to_string(),
        leaf,
        path,
        description: None,
        meta: None,
    }
}

pub(crate) fn build_columns(raw: impl IntoIterator<Item = (String, String, Option<bool>)>) -> Vec<SqlResultColumn> {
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
