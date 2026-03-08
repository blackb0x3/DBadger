use std::{collections::HashMap, path::Path, sync::OnceLock, time::Instant};

use anyhow::{anyhow, Context, Result};
use async_trait::async_trait;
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
            message: format!("Statement completed. {} rows affected.", result.rows_affected()),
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
            .with_context(|| format!("Failed to connect to {}", connection_label(&self.connection)))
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
                        let schema_name = row
                            .try_get::<String, _>("schema_name")
                            .unwrap_or_default();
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
                        let kind = row.try_get::<String, _>("kind").unwrap_or_else(|_| "table".to_string());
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
                        let schema_name = row.try_get::<String, _>("name").unwrap_or_else(|_| "main".to_string());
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
                        let kind = row.try_get::<String, _>("type").unwrap_or_else(|_| "table".to_string());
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
                let filter = value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let cursor = collection.find(filter).limit(command.limit.unwrap_or(100)).await?;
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
                let filter = value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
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
                let filter = value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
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
            } => (uri.clone(), username.clone(), password.clone(), database.clone()),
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
