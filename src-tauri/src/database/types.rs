use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

// ---------------------------------------------------------------------------
// Connection configuration types
// ---------------------------------------------------------------------------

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

pub(crate) fn default_azure_sql_schema_visibility() -> AzureSqlSchemaVisibility {
    AzureSqlSchemaVisibility::DboOnly
}

// ---------------------------------------------------------------------------
// Schema browser types
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SchemaNodeKind {
    Database,
    Schema,
    Table,
    View,
    Function,
    Procedure,
    Collection,
    Column,
    Field,
    Label,
    Property,
    RelationshipType,
}

impl From<&str> for SchemaNodeKind {
    fn from(s: &str) -> Self {
        match s {
            "database" => Self::Database,
            "schema" => Self::Schema,
            "view" => Self::View,
            "function" => Self::Function,
            "procedure" => Self::Procedure,
            "collection" => Self::Collection,
            "column" => Self::Column,
            "field" => Self::Field,
            "label" => Self::Label,
            "property" => Self::Property,
            "relationshipType" => Self::RelationshipType,
            _ => Self::Table,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchemaNode {
    pub id: String,
    pub label: String,
    pub kind: SchemaNodeKind,
    pub leaf: bool,
    pub path: Vec<String>,
    pub description: Option<String>,
    pub meta: Option<HashMap<String, String>>,
}

// ---------------------------------------------------------------------------
// Command / IPC response types
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Query result types
// ---------------------------------------------------------------------------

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
#[serde(tag = "kind")]
pub enum QueryResultSetData {
    // rename_all = "camelCase" must be on each variant, not just the enum,
    // because enum-level rename_all only renames variant names, not struct
    // variant fields.
    #[serde(rename = "table", rename_all = "camelCase")]
    Table {
        columns: Vec<SqlResultColumn>,
        rows: Vec<Map<String, Value>>,
        row_count: usize,
        message: Option<String>,
    },
    #[serde(rename = "documents", rename_all = "camelCase")]
    Documents {
        documents: Vec<Value>,
        row_count: usize,
        summary: Option<ResultSummary>,
        graph: Option<GraphResultData>,
    },
    #[serde(rename = "message", rename_all = "camelCase")]
    Message {
        message: String,
        summary: Option<ResultSummary>,
    },
}
