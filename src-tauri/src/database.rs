use std::{collections::HashMap, path::Path, sync::OnceLock, time::Instant};

use anyhow::{anyhow, Context, Result};
use async_trait::async_trait;
use azure_core::credentials::{Secret, TokenCredential};
use azure_identity::{
    ClientSecretCredential, DeveloperToolsCredential, ManagedIdentityCredential,
    ManagedIdentityCredentialOptions, UserAssignedId,
};
use futures::TryStreamExt;
use mongodb::{
    bson::{self, Document},
    Client as MongoClient,
};
use neo4rs::{query as neo_query, ConfigBuilder, Graph};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sqlx::{
    any::{install_default_drivers, AnyPoolOptions},
    AnyPool, Column, Executor, Row, TypeInfo,
};
use sqlx_core::any::AnyValueKind;
use tiberius::{
    error::Error as TiberiusError, AuthMethod, Client as TiberiusClient, ColumnData, ColumnType,
    Config as TiberiusConfig, EncryptionLevel,
};
use tokio::net::TcpStream;
use tokio_util::compat::{Compat, TokioAsyncWriteCompatExt};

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
        auth: AzureSqlAuth,
    },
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
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum QueryExecutionResult {
    Table {
        columns: Vec<SqlResultColumn>,
        rows: Vec<Map<String, Value>>,
        row_count: usize,
        execution_time_ms: u64,
        message: Option<String>,
    },
    Documents {
        documents: Vec<Value>,
        row_count: usize,
        execution_time_ms: u64,
        summary: Option<ResultSummary>,
    },
    Message {
        message: String,
        execution_time_ms: u64,
        summary: Option<ResultSummary>,
    },
}

#[async_trait]
pub trait DatabaseAdapter: Send + Sync {
    async fn test_connection(&self) -> Result<String>;
    async fn fetch_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>>;
    async fn execute_query(&self, query: &str) -> Result<QueryExecutionResult>;
}

pub fn adapter_for(connection: ConnectionConfig) -> Box<dyn DatabaseAdapter> {
    match connection {
        ConnectionConfig::PostgreSql { .. } => Box::new(SqlAdapter {
            connection,
            dialect: SqlDialect::PostgreSql,
        }),
        ConnectionConfig::Sqlite { .. } => Box::new(SqlAdapter {
            connection,
            dialect: SqlDialect::Sqlite,
        }),
        ConnectionConfig::MongoDb { .. } => Box::new(MongoAdapter { connection }),
        ConnectionConfig::Neo4j { .. } => Box::new(Neo4jAdapter { connection }),
        ConnectionConfig::AzureSql { .. } => Box::new(AzureSqlAdapter { connection }),
    }
}

pub fn init_sql_drivers() {
    static DRIVERS: OnceLock<()> = OnceLock::new();
    DRIVERS.get_or_init(|| {
        install_default_drivers();
    });
}

enum SqlDialect {
    PostgreSql,
    Sqlite,
}

struct SqlAdapter {
    connection: ConnectionConfig,
    dialect: SqlDialect,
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
        let describe = (&pool).describe(query).await?;
        let columns = sql_result_columns(&describe);

        if !columns.is_empty() {
            let rows: Vec<sqlx::any::AnyRow> = sqlx::query(query).fetch_all(&pool).await?;
            let payload = rows
                .iter()
                .map(|row| any_row_to_json(row, &columns))
                .collect::<Vec<_>>();
            let row_count = payload.len();
            let message = if row_count == 0 {
                Some("Query returned 0 rows.".to_string())
            } else {
                None
            };

            return Ok(QueryExecutionResult::Table {
                columns,
                row_count,
                rows: payload,
                execution_time_ms: elapsed_ms(started_at),
                message,
            });
        }

        let result: sqlx::any::AnyQueryResult = sqlx::query(query).execute(&pool).await?;
        Ok(QueryExecutionResult::Message {
            message: format!(
                "Statement completed. {} rows affected.",
                result.rows_affected()
            ),
            execution_time_ms: elapsed_ms(started_at),
            summary: Some(ResultSummary {
                rows: Some(result.rows_affected() as usize),
                details: None,
            }),
        })
    }
}

impl SqlAdapter {
    async fn connect_sql(&self, database_override: Option<&str>) -> Result<AnyPool> {
        init_sql_drivers();

        let url = match &self.connection {
            ConnectionConfig::PostgreSql {
                host,
                port,
                database,
                username,
                password,
                ssl,
                ..
            } => format!(
                "postgres://{}:{}@{}:{}/{}?sslmode={}",
                username,
                password,
                host,
                port,
                database_override.unwrap_or(database),
                if *ssl { "require" } else { "disable" }
            ),
            ConnectionConfig::Sqlite { file_path, .. } => sqlite_url(file_path),
            _ => unreachable!("SQL adapter received non-SQL connection"),
        };

        AnyPoolOptions::new()
            .max_connections(5)
            .connect(&url)
            .await
            .with_context(|| {
                format!(
                    "Failed to connect to {}",
                    connection_label(&self.connection)
                )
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
        let file_label = match &self.connection {
            ConnectionConfig::Sqlite { file_path, .. } if file_path == ":memory:" => {
                "memory".to_string()
            }
            ConnectionConfig::Sqlite { file_path, .. } => Path::new(file_path)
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
                    "SELECT name, type FROM \"{}\".sqlite_schema
                     WHERE type IN ('table', 'view')
                     AND name NOT LIKE 'sqlite_%'
                     ORDER BY type, name",
                    schema_name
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

type AzureSqlClient = TiberiusClient<Compat<TcpStream>>;
const AZURE_SQL_SCOPE: &str = "https://database.windows.net/.default";

struct AzureSqlAdapter {
    connection: ConnectionConfig,
}

#[async_trait]
impl DatabaseAdapter for AzureSqlAdapter {
    async fn test_connection(&self) -> Result<String> {
        let mut client = self.connect().await?;
        let row = client
            .query("SELECT DB_NAME() AS current_database", &[])
            .await?
            .into_row()
            .await?;
        let database_name = row
            .and_then(|row| {
                row.get::<&str, _>("current_database")
                    .map(ToOwned::to_owned)
            })
            .unwrap_or_else(|| self.database_name().to_string());

        Ok(format!(
            "Connection established successfully to {database_name}."
        ))
    }

    async fn fetch_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>> {
        match node {
            None => {
                let database_name = self.database_name().to_string();
                Ok(vec![schema_node(
                    "database",
                    &database_name,
                    vec![database_name.clone()],
                    false,
                )])
            }
            Some(node) if node.kind == "database" => {
                let mut client = self.connect().await?;
                let rows = client
                    .query(
                        "SELECT name
                         FROM sys.schemas
                         WHERE name NOT IN ('sys', 'INFORMATION_SCHEMA', 'guest')
                         ORDER BY name",
                        &[],
                    )
                    .await?
                    .into_first_result()
                    .await?;

                Ok(rows
                    .into_iter()
                    .filter_map(|row| row.get::<&str, _>("name").map(ToOwned::to_owned))
                    .map(|schema_name| {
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
                let schema_name = node
                    .path
                    .get(1)
                    .context("Missing Azure SQL schema name in path.")?
                    .clone();
                let mut client = self.connect().await?;
                let rows = client
                    .query(
                        "SELECT o.name,
                                CASE
                                    WHEN o.type IN ('V') THEN 'view'
                                    WHEN o.type IN ('P', 'PC') THEN 'procedure'
                                    WHEN o.type IN ('FN', 'IF', 'TF', 'FS', 'FT') THEN 'function'
                                    ELSE 'table'
                                END AS kind
                         FROM sys.objects o
                         INNER JOIN sys.schemas s ON s.schema_id = o.schema_id
                         WHERE s.name = @P1
                           AND o.type IN ('U', 'V', 'P', 'PC', 'FN', 'IF', 'TF', 'FS', 'FT')
                         ORDER BY kind, o.name",
                        &[&schema_name],
                    )
                    .await?
                    .into_first_result()
                    .await?;

                Ok(rows
                    .into_iter()
                    .map(|row| {
                        let name = row.get::<&str, _>("name").unwrap_or_default().to_string();
                        let kind = row.get::<&str, _>("kind").unwrap_or("table").to_string();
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

    async fn execute_query(&self, query: &str) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        let mut client = self.connect().await?;

        match self.describe_query(&mut client, query).await {
            Ok(columns) if !columns.is_empty() => {
                let rows = azure_query_rows(&mut client, query).await?;
                let payload = rows
                    .iter()
                    .map(|row| azure_row_to_json(row, &columns))
                    .collect::<Vec<_>>();
                let row_count = payload.len();
                let message = if row_count == 0 {
                    Some("Query returned 0 rows.".to_string())
                } else {
                    None
                };

                Ok(QueryExecutionResult::Table {
                    columns,
                    rows: payload,
                    row_count,
                    execution_time_ms: elapsed_ms(started_at),
                    message,
                })
            }
            Ok(_) => {
                let result = client.execute(query, &[]).await?;
                let rows_affected = result.total();

                Ok(QueryExecutionResult::Message {
                    message: format!("Statement completed. {} rows affected.", rows_affected),
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(rows_affected as usize),
                        details: None,
                    }),
                })
            }
            Err(_) if azure_query_should_fetch_rows(query) => {
                let mut stream = client.query(query, &[]).await?;
                let columns = stream
                    .columns()
                    .await?
                    .map(azure_stream_columns)
                    .unwrap_or_default();
                let rows = stream.into_first_result().await?;
                let payload = rows
                    .iter()
                    .map(|row| azure_row_to_json(row, &columns))
                    .collect::<Vec<_>>();
                let row_count = payload.len();

                Ok(QueryExecutionResult::Table {
                    columns,
                    rows: payload,
                    row_count,
                    execution_time_ms: elapsed_ms(started_at),
                    message: if row_count == 0 {
                        Some("Query returned 0 rows.".to_string())
                    } else {
                        None
                    },
                })
            }
            Err(_) => {
                let result = client.execute(query, &[]).await?;
                let rows_affected = result.total();

                Ok(QueryExecutionResult::Message {
                    message: format!("Statement completed. {} rows affected.", rows_affected),
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(rows_affected as usize),
                        details: None,
                    }),
                })
            }
        }
    }
}

impl AzureSqlAdapter {
    fn database_name(&self) -> &str {
        match &self.connection {
            ConnectionConfig::AzureSql { database, .. } => database,
            _ => unreachable!("Azure SQL adapter received non-Azure SQL connection"),
        }
    }

    async fn connect(&self) -> Result<AzureSqlClient> {
        let mut config = self.config()?;
        config.authentication(self.auth_method().await?);

        match azure_sql_connect(config.clone()).await {
            Ok(client) => Ok(client),
            Err(TiberiusError::Routing { host, port }) => {
                let mut rerouted = config;
                rerouted.host(host);
                rerouted.port(port);
                azure_sql_connect(rerouted)
                    .await
                    .context("Azure SQL redirected the connection to an alternate address.")
            }
            Err(error) => Err(error).context("Failed to connect to Azure SQL."),
        }
    }

    fn config(&self) -> Result<TiberiusConfig> {
        let (server, port, database, encrypt, trust_server_certificate) = match &self.connection {
            ConnectionConfig::AzureSql {
                server,
                port,
                database,
                encrypt,
                trust_server_certificate,
                ..
            } => (
                server.clone(),
                *port,
                database.clone(),
                *encrypt,
                *trust_server_certificate,
            ),
            _ => unreachable!("Azure SQL adapter received non-Azure SQL connection"),
        };

        let mut config = TiberiusConfig::new();
        config.host(server);
        config.port(port);
        config.database(database);
        config.application_name("DBadger");
        config.encryption(if encrypt {
            EncryptionLevel::Required
        } else {
            EncryptionLevel::Off
        });

        if trust_server_certificate {
            config.trust_cert();
        }

        Ok(config)
    }

    async fn auth_method(&self) -> Result<AuthMethod> {
        let auth = match &self.connection {
            ConnectionConfig::AzureSql { auth, .. } => auth,
            _ => unreachable!("Azure SQL adapter received non-Azure SQL connection"),
        };

        match auth {
            AzureSqlAuth::Sql { username, password } => {
                Ok(AuthMethod::sql_server(username.clone(), password.clone()))
            }
            AzureSqlAuth::EntraDeveloper => {
                let credential = DeveloperToolsCredential::new(None)
                    .context("Failed to initialize Microsoft Entra developer-tools credential.")?;
                let token = credential
                    .get_token(&[AZURE_SQL_SCOPE], None)
                    .await
                    .context(
                    "Failed to acquire an Azure SQL token from Azure CLI or Azure Developer CLI.",
                )?;
                Ok(AuthMethod::aad_token(token.token.secret()))
            }
            AzureSqlAuth::EntraServicePrincipal {
                tenant_id,
                client_id,
                client_secret,
            } => {
                let credential = ClientSecretCredential::new(
                    tenant_id,
                    client_id.clone(),
                    Secret::new(client_secret.clone()),
                    None,
                )
                .context("Failed to initialize Microsoft Entra service-principal credential.")?;
                let token = credential
                    .get_token(&[AZURE_SQL_SCOPE], None)
                    .await
                    .context(
                    "Failed to acquire an Azure SQL token with the configured service principal.",
                )?;
                Ok(AuthMethod::aad_token(token.token.secret()))
            }
            AzureSqlAuth::EntraManagedIdentity { client_id } => {
                let credential =
                    ManagedIdentityCredential::new(Some(ManagedIdentityCredentialOptions {
                        user_assigned_id: client_id.clone().map(UserAssignedId::ClientId),
                        ..Default::default()
                    }))
                    .context("Failed to initialize Microsoft Entra managed-identity credential.")?;
                let token = credential
                    .get_token(&[AZURE_SQL_SCOPE], None)
                    .await
                    .context("Failed to acquire an Azure SQL token from managed identity.")?;
                Ok(AuthMethod::aad_token(token.token.secret()))
            }
        }
    }

    async fn describe_query(
        &self,
        client: &mut AzureSqlClient,
        query: &str,
    ) -> Result<Vec<SqlResultColumn>> {
        let rows = client
            .query("EXEC sp_describe_first_result_set @P1, NULL, 0", &[&query])
            .await?
            .into_first_result()
            .await?;
        let mut seen_names = HashMap::new();
        let mut columns = Vec::with_capacity(rows.len());

        for (index, row) in rows.into_iter().enumerate() {
            let base_name = row
                .get::<&str, _>("name")
                .filter(|name| !name.is_empty())
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| format!("column_{}", index + 1));
            let occurrence = seen_names
                .entry(base_name.clone())
                .and_modify(|count| *count += 1)
                .or_insert(1);
            let key = if *occurrence == 1 {
                base_name.clone()
            } else {
                format!("{base_name}__{}", *occurrence)
            };
            let data_type = row
                .get::<&str, _>("system_type_name")
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| "sql_variant".to_string());

            columns.push(SqlResultColumn {
                key,
                name: base_name,
                data_type,
                nullable: row.get::<bool, _>("is_nullable"),
            });
        }

        Ok(columns)
    }
}

struct MongoAdapter {
    connection: ConnectionConfig,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MongoCommand {
    database: Option<String>,
    collection: Option<String>,
    operation: String,
    filter: Option<Value>,
    document: Option<Value>,
    documents: Option<Vec<Value>>,
    update: Option<Value>,
    replacement: Option<Value>,
    pipeline: Option<Vec<Value>>,
    limit: Option<i64>,
}

#[async_trait]
impl DatabaseAdapter for MongoAdapter {
    async fn test_connection(&self) -> Result<String> {
        let client = self.client().await?;
        client.list_database_names().await?;
        Ok("Connection established successfully.".to_string())
    }

    async fn fetch_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>> {
        let client = self.client().await?;

        match node {
            None => {
                let databases = client.list_database_names().await?;
                Ok(databases
                    .into_iter()
                    .map(|name| schema_node("database", &name, vec![name.clone()], false))
                    .collect())
            }
            Some(node) if node.kind == "database" => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing MongoDB database node path.")?;
                let collections = client
                    .database(database_name)
                    .list_collection_names()
                    .await?;
                Ok(collections
                    .into_iter()
                    .map(|name| {
                        schema_node(
                            "collection",
                            &name,
                            vec![database_name.clone(), name.clone()],
                            true,
                        )
                    })
                    .collect())
            }
            Some(_) => Ok(vec![]),
        }
    }

    async fn execute_query(&self, query: &str) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        let client = self.client().await?;
        let command: MongoCommand =
            serde_json::from_str(query).context("MongoDB queries must be valid JSON documents.")?;

        let database_name = command
            .database
            .or_else(|| match &self.connection {
                ConnectionConfig::MongoDb { database, .. } => database.clone(),
                _ => None,
            })
            .context("MongoDB queries require a `database` field or a default database on the connection.")?;
        let database = client.database(&database_name);
        let operation = command.operation.to_ascii_lowercase();

        match operation.as_str() {
            "find" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `find` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let filter =
                    value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let cursor = collection
                    .find(filter)
                    .limit(command.limit.unwrap_or(100))
                    .await?;
                let documents = cursor
                    .try_collect::<Vec<Document>>()
                    .await?
                    .into_iter()
                    .map(document_to_json)
                    .collect::<Result<Vec<_>>>()?;
                let row_count = documents.len();
                Ok(QueryExecutionResult::Documents {
                    row_count,
                    documents,
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(row_count),
                        details: Some(Value::String(collection_name)),
                    }),
                })
            }
            "aggregate" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `aggregate` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let pipeline = command
                    .pipeline
                    .unwrap_or_default()
                    .into_iter()
                    .map(value_to_document)
                    .collect::<Result<Vec<_>>>()?;
                let cursor = collection.aggregate(pipeline).await?;
                let documents = cursor
                    .try_collect::<Vec<Document>>()
                    .await?
                    .into_iter()
                    .map(document_to_json)
                    .collect::<Result<Vec<_>>>()?;
                let row_count = documents.len();
                Ok(QueryExecutionResult::Documents {
                    row_count,
                    documents,
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(row_count),
                        details: Some(Value::String(collection_name)),
                    }),
                })
            }
            "insertone" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `insertOne` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let document =
                    value_to_document(command.document.context("Missing `document` payload.")?)?;
                let result = collection.insert_one(document).await?;
                Ok(QueryExecutionResult::Message {
                    message: "Document inserted successfully.".to_string(),
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(1),
                        details: Some(serde_json::to_value(result)?),
                    }),
                })
            }
            "insertmany" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `insertMany` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let documents = command
                    .documents
                    .context("Missing `documents` payload.")?
                    .into_iter()
                    .map(value_to_document)
                    .collect::<Result<Vec<_>>>()?;
                let inserted_count = documents.len();
                let result = collection.insert_many(documents).await?;
                Ok(QueryExecutionResult::Message {
                    message: "Documents inserted successfully.".to_string(),
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(inserted_count),
                        details: Some(serde_json::to_value(result)?),
                    }),
                })
            }
            "updateone" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `updateOne` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let filter =
                    value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let update =
                    value_to_document(command.update.context("Missing `update` payload.")?)?;
                let result = collection.update_one(filter, update).await?;
                Ok(QueryExecutionResult::Message {
                    message: "Document updated successfully.".to_string(),
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(result.modified_count as usize),
                        details: Some(serde_json::to_value(result)?),
                    }),
                })
            }
            "replaceone" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `replaceOne` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let filter =
                    value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let replacement = value_to_document(
                    command
                        .replacement
                        .context("Missing `replacement` payload.")?,
                )?;
                let result = collection.replace_one(filter, replacement).await?;
                Ok(QueryExecutionResult::Message {
                    message: "Document replaced successfully.".to_string(),
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(result.modified_count as usize),
                        details: Some(serde_json::to_value(result)?),
                    }),
                })
            }
            "deletemany" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `deleteMany` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let filter =
                    value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let result = collection.delete_many(filter).await?;
                Ok(QueryExecutionResult::Message {
                    message: "Documents deleted successfully.".to_string(),
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(result.deleted_count as usize),
                        details: Some(serde_json::to_value(result)?),
                    }),
                })
            }
            "runcommand" => {
                let document =
                    value_to_document(command.document.context("Missing `document` payload.")?)?;
                let result = database.run_command(document).await?;
                Ok(QueryExecutionResult::Documents {
                    row_count: 1,
                    documents: vec![document_to_json(result)?],
                    execution_time_ms: elapsed_ms(started_at),
                    summary: Some(ResultSummary {
                        rows: Some(1),
                        details: None,
                    }),
                })
            }
            other => Err(anyhow!("Unsupported MongoDB operation `{other}`.")),
        }
    }
}

impl MongoAdapter {
    async fn client(&self) -> Result<MongoClient> {
        let connection_string = match &self.connection {
            ConnectionConfig::MongoDb {
                connection_string, ..
            } => connection_string.clone(),
            _ => unreachable!("Mongo adapter received non-MongoDB connection"),
        };

        MongoClient::with_uri_str(&connection_string)
            .await
            .context("Failed to connect to MongoDB.")
    }
}

struct Neo4jAdapter {
    connection: ConnectionConfig,
}

#[async_trait]
impl DatabaseAdapter for Neo4jAdapter {
    async fn test_connection(&self) -> Result<String> {
        let graph = self.graph()?;
        let mut stream = graph.execute(neo_query("RETURN 1 AS ok")).await?;
        stream.next().await?;
        Ok("Connection established successfully.".to_string())
    }

    async fn fetch_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>> {
        if node.is_some() {
            return Ok(vec![]);
        }

        let graph = self.graph()?;
        let mut labels = graph
            .execute(neo_query(
                "CALL db.labels() YIELD label RETURN label ORDER BY label",
            ))
            .await?;
        let mut relationship_types = graph
            .execute(neo_query(
                "CALL db.relationshipTypes() YIELD relationshipType RETURN relationshipType ORDER BY relationshipType",
            ))
            .await?;
        let mut nodes = Vec::new();

        while let Some(row) = labels.next().await? {
            let label = row.get::<String>("label")?;
            nodes.push(schema_node("label", &label, vec![label.clone()], true));
        }

        while let Some(row) = relationship_types.next().await? {
            let label = row.get::<String>("relationshipType")?;
            nodes.push(schema_node(
                "relationshipType",
                &label,
                vec![label.clone()],
                true,
            ));
        }

        Ok(nodes)
    }

    async fn execute_query(&self, query: &str) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        let graph = self.graph()?;
        let normalized = query.trim().to_ascii_lowercase();
        let should_stream_rows = normalized.contains(" return ")
            || normalized.starts_with("return")
            || normalized.starts_with("match")
            || normalized.starts_with("call")
            || normalized.starts_with("with")
            || normalized.starts_with("unwind");

        if should_stream_rows {
            let mut stream = graph.execute(neo_query(query)).await?;
            let mut documents = Vec::new();

            while let Some(row) = stream.next().await? {
                documents.push(row.to::<Value>().unwrap_or_else(|_| neo_row_to_json(&row)));
            }
            let row_count = documents.len();

            return Ok(QueryExecutionResult::Documents {
                row_count,
                documents,
                execution_time_ms: elapsed_ms(started_at),
                summary: Some(ResultSummary {
                    rows: Some(row_count),
                    details: None,
                }),
            });
        }

        graph.run(neo_query(query)).await?;
        Ok(QueryExecutionResult::Message {
            message: "Cypher statement completed.".to_string(),
            execution_time_ms: elapsed_ms(started_at),
            summary: None,
        })
    }
}

impl Neo4jAdapter {
    fn graph(&self) -> Result<Graph> {
        let (uri, username, password, database) = match &self.connection {
            ConnectionConfig::Neo4j {
                uri,
                username,
                password,
                database,
                ..
            } => (
                uri.clone(),
                username.clone(),
                password.clone(),
                database.clone(),
            ),
            _ => unreachable!("Neo4j adapter received non-Neo4j connection"),
        };

        let mut builder = ConfigBuilder::default()
            .uri(uri)
            .user(username)
            .password(password);
        if let Some(database_name) = database {
            builder = builder.db(database_name);
        }

        Graph::connect(builder.build()?).context("Failed to connect to Neo4j.")
    }
}

fn schema_node(kind: &str, label: &str, path: Vec<String>, leaf: bool) -> SchemaNode {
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

fn sqlite_url(file_path: &str) -> String {
    if file_path == ":memory:" {
        "sqlite::memory:".to_string()
    } else if file_path.starts_with('/') {
        format!("sqlite://{file_path}")
    } else {
        format!("sqlite:///{file_path}")
    }
}

fn connection_label(connection: &ConnectionConfig) -> &'static str {
    match connection {
        ConnectionConfig::PostgreSql { .. } => "PostgreSQL",
        ConnectionConfig::Sqlite { .. } => "SQLite",
        ConnectionConfig::MongoDb { .. } => "MongoDB",
        ConnectionConfig::Neo4j { .. } => "Neo4j",
        ConnectionConfig::AzureSql { .. } => "Azure SQL",
    }
}

fn sql_result_columns(describe: &sqlx::Describe<sqlx::Any>) -> Vec<SqlResultColumn> {
    let mut seen_names = HashMap::new();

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
                data_type: column.type_info().name().to_string(),
                nullable: describe.nullable(index),
            }
        })
        .collect()
}

async fn azure_sql_connect(
    config: TiberiusConfig,
) -> std::result::Result<AzureSqlClient, TiberiusError> {
    let tcp = TcpStream::connect(config.get_addr()).await?;
    tcp.set_nodelay(true)?;
    TiberiusClient::connect(config, tcp.compat_write()).await
}

async fn azure_query_rows(client: &mut AzureSqlClient, query: &str) -> Result<Vec<tiberius::Row>> {
    client
        .query(query, &[])
        .await?
        .into_first_result()
        .await
        .map_err(Into::into)
}

fn azure_stream_columns(columns: &[tiberius::Column]) -> Vec<SqlResultColumn> {
    let mut seen_names = HashMap::new();

    columns
        .iter()
        .enumerate()
        .map(|(index, column)| {
            let base_name = if column.name().is_empty() {
                format!("column_{}", index + 1)
            } else {
                column.name().to_string()
            };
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
                data_type: azure_column_type_name(column.column_type()),
                nullable: None,
            }
        })
        .collect()
}

fn azure_column_type_name(column_type: ColumnType) -> String {
    match column_type {
        ColumnType::Null => "null",
        ColumnType::Bit | ColumnType::Bitn => "bit",
        ColumnType::Int1 => "tinyint",
        ColumnType::Int2 => "smallint",
        ColumnType::Int4 => "int",
        ColumnType::Int8 => "bigint",
        ColumnType::Float4 => "float(24)",
        ColumnType::Float8 => "float(53)",
        ColumnType::Money => "money",
        ColumnType::Money4 => "smallmoney",
        ColumnType::Datetime4 => "smalldatetime",
        ColumnType::Datetime | ColumnType::Datetimen => "datetime",
        ColumnType::Daten => "date",
        ColumnType::Timen => "time",
        ColumnType::Datetime2 => "datetime2",
        ColumnType::DatetimeOffsetn => "datetimeoffset",
        ColumnType::Guid => "uniqueidentifier",
        ColumnType::Intn => "int",
        ColumnType::Decimaln => "decimal",
        ColumnType::Numericn => "numeric",
        ColumnType::Floatn => "float",
        ColumnType::BigVarBin | ColumnType::BigBinary | ColumnType::Image => "varbinary",
        ColumnType::BigVarChar | ColumnType::BigChar | ColumnType::Text => "varchar",
        ColumnType::NVarchar | ColumnType::NChar | ColumnType::NText => "nvarchar",
        ColumnType::Xml => "xml",
        ColumnType::Udt => "udt",
        ColumnType::SSVariant => "sql_variant",
    }
    .to_string()
}

fn azure_row_to_json(row: &tiberius::Row, columns: &[SqlResultColumn]) -> Map<String, Value> {
    let mut map = Map::new();

    for (index, (_, value)) in row.cells().enumerate() {
        let key = columns
            .get(index)
            .map(|column| column.key.clone())
            .unwrap_or_else(|| format!("column_{}", index + 1));
        map.insert(key, azure_column_data_to_json(value));
    }

    map
}

fn azure_column_data_to_json(value: &ColumnData<'static>) -> Value {
    match value {
        ColumnData::U8(Some(value)) => Value::from(*value),
        ColumnData::I16(Some(value)) => Value::from(*value),
        ColumnData::I32(Some(value)) => Value::from(*value),
        ColumnData::I64(Some(value)) => Value::from(*value),
        ColumnData::F32(Some(value)) => Value::from(*value as f64),
        ColumnData::F64(Some(value)) => Value::from(*value),
        ColumnData::Bit(Some(value)) => Value::Bool(*value),
        ColumnData::String(Some(value)) => Value::String(value.to_string()),
        ColumnData::Guid(Some(value)) => Value::String(value.to_string()),
        ColumnData::Binary(Some(value)) => Value::String(format!("binary({} bytes)", value.len())),
        ColumnData::Numeric(Some(value)) => Value::String(value.to_string()),
        ColumnData::Xml(Some(value)) => Value::String(value.to_string()),
        ColumnData::DateTime(Some(value)) => Value::String(format!("{value:?}")),
        ColumnData::SmallDateTime(Some(value)) => Value::String(format!("{value:?}")),
        ColumnData::Time(Some(value)) => Value::String(format!("{value:?}")),
        ColumnData::Date(Some(value)) => Value::String(format!("{value:?}")),
        ColumnData::DateTime2(Some(value)) => Value::String(format!("{value:?}")),
        ColumnData::DateTimeOffset(Some(value)) => Value::String(format!("{value:?}")),
        _ => Value::Null,
    }
}

fn azure_query_should_fetch_rows(query: &str) -> bool {
    let normalized = query.trim().to_ascii_lowercase();

    normalized.starts_with("select")
        || normalized.starts_with("with")
        || normalized.starts_with("exec")
        || normalized.starts_with("execute")
        || normalized.contains(" output ")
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

fn value_to_document(value: Value) -> Result<Document> {
    bson::to_document(&value).context("Expected a JSON object document.")
}

fn document_to_json(document: Document) -> Result<Value> {
    serde_json::to_value(document).context("Failed to serialize BSON document.")
}

fn neo_row_to_json(row: &neo4rs::Row) -> Value {
    let mut map = Map::new();
    for key in row.keys() {
        let field_name = key.to_string();
        let field_value = row.get::<Value>(&field_name).unwrap_or(Value::Null);
        map.insert(field_name, field_value);
    }
    Value::Object(map)
}

fn elapsed_ms(started_at: Instant) -> u64 {
    started_at.elapsed().as_millis() as u64
}
