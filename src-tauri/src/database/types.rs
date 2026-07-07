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
    #[serde(rename = "mysql", rename_all = "camelCase")]
    MySql {
        id: String,
        name: String,
        host: String,
        port: u16,
        database: String,
        username: String,
        password: String,
        #[serde(default = "default_mysql_ssl_mode")]
        ssl_mode: MySqlSslMode,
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct SafeConnectionMetadata {
    pub id: String,
    pub name: String,
    pub kind: &'static str,
    pub endpoint: Option<String>,
    pub database: Option<String>,
    pub auth_mode: Option<&'static str>,
}

pub(crate) fn safe_connection_metadata(connection: &ConnectionConfig) -> SafeConnectionMetadata {
    match connection {
        ConnectionConfig::PostgreSql {
            id,
            name,
            host,
            port,
            database,
            ssl: _,
            ..
        } => SafeConnectionMetadata {
            id: id.clone(),
            name: name.clone(),
            kind: "postgresql",
            endpoint: Some(format!("{host}:{port}")),
            database: Some(database.clone()),
            auth_mode: None,
        },
        ConnectionConfig::MySql {
            id,
            name,
            host,
            port,
            database,
            ..
        } => SafeConnectionMetadata {
            id: id.clone(),
            name: name.clone(),
            kind: "mysql",
            endpoint: Some(format!("{host}:{port}")),
            database: Some(database.clone()),
            auth_mode: None,
        },
        ConnectionConfig::Sqlite { id, name, .. } => SafeConnectionMetadata {
            id: id.clone(),
            name: name.clone(),
            kind: "sqlite",
            endpoint: None,
            database: None,
            auth_mode: None,
        },
        ConnectionConfig::MongoDb {
            id, name, database, ..
        } => SafeConnectionMetadata {
            id: id.clone(),
            name: name.clone(),
            kind: "mongodb",
            endpoint: None,
            database: database.clone(),
            auth_mode: None,
        },
        ConnectionConfig::Neo4j {
            id, name, database, ..
        } => SafeConnectionMetadata {
            id: id.clone(),
            name: name.clone(),
            kind: "neo4j",
            endpoint: None,
            database: database.clone(),
            auth_mode: None,
        },
        ConnectionConfig::AzureSql {
            id,
            name,
            server,
            port,
            database,
            auth,
            ..
        } => SafeConnectionMetadata {
            id: id.clone(),
            name: name.clone(),
            kind: "azuresql",
            endpoint: Some(format!("{server}:{port}")),
            database: Some(database.clone()),
            auth_mode: Some(auth.safe_mode()),
        },
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum MySqlSslMode {
    Disabled,
    #[default]
    Preferred,
    Required,
}

pub(crate) fn default_mysql_ssl_mode() -> MySqlSslMode {
    MySqlSslMode::Preferred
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

impl AzureSqlAuth {
    fn safe_mode(&self) -> &'static str {
        match self {
            Self::Sql { .. } => "sql",
            Self::EntraDeveloper => "entraDeveloper",
            Self::EntraServicePrincipal { .. } => "entraServicePrincipal",
            Self::EntraManagedIdentity { .. } => "entraManagedIdentity",
        }
    }
}

pub(crate) fn default_azure_sql_schema_visibility() -> AzureSqlSchemaVisibility {
    AzureSqlSchemaVisibility::DboOnly
}

#[cfg(test)]
mod tests {
    use super::{
        safe_connection_metadata, AzureSqlAuth, AzureSqlSchemaVisibility, ConnectionConfig,
        MySqlSslMode, QueryParameterValue, QueryParameters, SafeConnectionMetadata,
    };
    use serde_json::json;

    #[test]
    fn redaction_excludes_database_urls_and_passwords() {
        let metadata = safe_connection_metadata(&ConnectionConfig::MongoDb {
            id: "mongo-1".to_string(),
            name: "Mongo".to_string(),
            connection_string: "mongodb://user:password@example/app".to_string(),
            database: Some("app".to_string()),
        });

        assert_eq!(
            metadata,
            SafeConnectionMetadata {
                id: "mongo-1".to_string(),
                name: "Mongo".to_string(),
                kind: "mongodb",
                endpoint: None,
                database: Some("app".to_string()),
                auth_mode: None,
            }
        );
        let rendered = format!("{metadata:?}");
        assert!(!rendered.contains("password"));
        assert!(!rendered.contains("mongodb://"));
    }

    #[test]
    fn redaction_reports_safe_azure_auth_mode_only() {
        let metadata = safe_connection_metadata(&ConnectionConfig::AzureSql {
            id: "azure-1".to_string(),
            name: "Azure SQL".to_string(),
            server: "server.database.windows.net".to_string(),
            port: 1433,
            database: "app".to_string(),
            encrypt: true,
            trust_server_certificate: false,
            schema_visibility: AzureSqlSchemaVisibility::All,
            auth: AzureSqlAuth::EntraServicePrincipal {
                tenant_id: "tenant".to_string(),
                client_id: "client".to_string(),
                client_secret: "secret".to_string(),
            },
        });

        assert_eq!(metadata.auth_mode, Some("entraServicePrincipal"));
        assert_eq!(
            metadata.endpoint,
            Some("server.database.windows.net:1433".to_string())
        );
        let rendered = format!("{metadata:?}");
        assert!(!rendered.contains("secret"));
        assert!(!rendered.contains("tenant"));
        assert!(!rendered.contains("client"));
    }

    #[test]
    fn redaction_reports_mysql_endpoint_without_credentials() {
        let metadata = safe_connection_metadata(&ConnectionConfig::MySql {
            id: "mysql-1".to_string(),
            name: "MySQL".to_string(),
            host: "db.example.com".to_string(),
            port: 3306,
            database: "app".to_string(),
            username: "user".to_string(),
            password: "secret".to_string(),
            ssl_mode: MySqlSslMode::Preferred,
        });

        assert_eq!(
            metadata,
            SafeConnectionMetadata {
                id: "mysql-1".to_string(),
                name: "MySQL".to_string(),
                kind: "mysql",
                endpoint: Some("db.example.com:3306".to_string()),
                database: Some("app".to_string()),
                auth_mode: None,
            }
        );
        let rendered = format!("{metadata:?}");
        assert!(!rendered.contains("secret"));
        assert!(!rendered.contains("user"));
    }

    #[test]
    fn query_parameters_deserialize_positional_values() {
        let parameters_result = serde_json::from_value::<QueryParameters>(json!({
            "positional": [
                { "type": "null" },
                { "type": "boolean", "value": true },
                { "type": "integer", "value": 42 },
                { "type": "float", "value": 4.2 },
                { "type": "string", "value": "Ada" },
                { "type": "json", "value": { "active": true } }
            ]
        }));
        assert!(parameters_result.is_ok());
        let parameters = match parameters_result {
            Ok(parameters) => parameters,
            Err(error) => panic!("valid query parameters: {error}"),
        };

        assert_eq!(parameters.count(), 6);
        assert_eq!(
            parameters.positional[2],
            QueryParameterValue::Integer { value: 42 }
        );
    }

    #[test]
    fn query_parameters_reject_unknown_value_type() {
        let result = serde_json::from_value::<QueryParameters>(json!({
            "positional": [{ "type": "date", "value": "2026-07-01" }]
        }));

        assert!(result.is_err());
    }

    #[test]
    fn query_parameters_validate_named_keys() {
        let parameters_result = serde_json::from_value::<QueryParameters>(json!({
            "named": {
                "customer_id": { "type": "integer", "value": 42 },
                "bad-name": { "type": "string", "value": "Ada" }
            }
        }));
        assert!(parameters_result.is_ok());
        let parameters = match parameters_result {
            Ok(parameters) => parameters,
            Err(error) => panic!("shape is valid before semantic validation: {error}"),
        };

        let error = parameters.validate_named_keys();
        assert!(error.is_err());
        let rendered = match error {
            Ok(()) => String::new(),
            Err(error) => format!("{error:#}"),
        };
        assert!(rendered.contains("Invalid query parameter name"));
        assert!(!rendered.contains("Ada"));
    }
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

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct QueryParameters {
    #[serde(default)]
    pub positional: Vec<QueryParameterValue>,
    #[serde(default)]
    pub named: HashMap<String, QueryParameterValue>,
}

impl QueryParameters {
    pub fn count(&self) -> usize {
        self.positional.len() + self.named.len()
    }

    pub fn validate_named_keys(&self) -> anyhow::Result<()> {
        for name in self.named.keys() {
            if !is_valid_parameter_name(name) {
                anyhow::bail!("Invalid query parameter name `{name}`.");
            }
        }

        Ok(())
    }
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum QueryParameterValue {
    Null,
    Boolean { value: bool },
    Integer { value: i64 },
    Float { value: f64 },
    String { value: String },
    Json { value: Value },
}

fn is_valid_parameter_name(name: &str) -> bool {
    let mut chars = name.chars();
    match chars.next() {
        Some(first) if first == '_' || first.is_ascii_alphabetic() => {}
        _ => return false,
    }

    chars.all(|ch| ch == '_' || ch.is_ascii_alphanumeric())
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
