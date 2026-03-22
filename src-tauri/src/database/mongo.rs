use std::{collections::HashMap, sync::Mutex, time::Instant};

use anyhow::{anyhow, Context, Result};
use async_trait::async_trait;
use futures::TryStreamExt;
use mongodb::{
    bson::{self, Document},
    Client as MongoClient,
};
use serde::Deserialize;
use serde_json::{Map, Value};

static MONGO_CLIENT_CACHE: std::sync::LazyLock<Mutex<HashMap<String, MongoClient>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

use super::{
    schema_node, single_execution_result, DatabaseAdapter, QueryExecutionResult,
    QueryResultSetData, ResultSummary, SchemaNode, SchemaNodeKind,
};

pub(crate) struct MongoAdapter {
    pub(crate) id: String,
    pub(crate) connection_string: String,
    pub(crate) default_database: Option<String>,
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
                    .map(|name| schema_node(SchemaNodeKind::Database, &name, vec![name.clone()], false))
                    .collect())
            }
            Some(node) if node.kind == SchemaNodeKind::Database => {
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
                            SchemaNodeKind::Collection,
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

    async fn execute_query(&self, query: &str, row_limit: Option<usize>) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        let client = self.client().await?;
        let command: MongoCommand =
            serde_json::from_str(query).context("MongoDB queries must be valid JSON documents.")?;

        let database_name = command
            .database
            .or_else(|| self.default_database.clone())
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
                let effective_limit = match (command.limit, row_limit) {
                    (Some(cmd), Some(setting)) => cmd.min(setting as i64),
                    (Some(cmd), None) => cmd,
                    (None, Some(setting)) => setting as i64,
                    (None, None) => 1000,
                };
                let cursor = collection
                    .find(filter)
                    .limit(effective_limit)
                    .await?;
                let documents = cursor
                    .try_collect::<Vec<Document>>()
                    .await?
                    .into_iter()
                    .map(document_to_json)
                    .collect::<Result<Vec<_>>>()?;
                let row_count = documents.len();
                Ok(single_execution_result(
                    QueryResultSetData::Documents {
                        documents,
                        row_count,
                        summary: Some(ResultSummary {
                            rows: Some(row_count),
                            details: Some(Value::String(collection_name)),
                        }),
                        graph: None,
                    },
                    started_at,
                ))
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
                Ok(single_execution_result(
                    QueryResultSetData::Documents {
                        documents,
                        row_count,
                        summary: Some(ResultSummary {
                            rows: Some(row_count),
                            details: Some(Value::String(collection_name)),
                        }),
                        graph: None,
                    },
                    started_at,
                ))
            }
            "insertone" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `insertOne` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let document =
                    value_to_document(command.document.context("Missing `document` payload.")?)?;
                let result = collection.insert_one(document).await?;
                Ok(single_execution_result(
                    QueryResultSetData::Message {
                        message: "Document inserted successfully.".to_string(),
                        summary: Some(ResultSummary {
                            rows: Some(1),
                            details: Some(serde_json::to_value(result)?),
                        }),
                    },
                    started_at,
                ))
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
                Ok(single_execution_result(
                    QueryResultSetData::Message {
                        message: "Documents inserted successfully.".to_string(),
                        summary: Some(ResultSummary {
                            rows: Some(inserted_count),
                            details: Some(serde_json::to_value(result)?),
                        }),
                    },
                    started_at,
                ))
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
                Ok(single_execution_result(
                    QueryResultSetData::Message {
                        message: "Document updated successfully.".to_string(),
                        summary: Some(ResultSummary {
                            rows: Some(result.modified_count as usize),
                            details: Some(serde_json::to_value(result)?),
                        }),
                    },
                    started_at,
                ))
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
                Ok(single_execution_result(
                    QueryResultSetData::Message {
                        message: "Document replaced successfully.".to_string(),
                        summary: Some(ResultSummary {
                            rows: Some(result.modified_count as usize),
                            details: Some(serde_json::to_value(result)?),
                        }),
                    },
                    started_at,
                ))
            }
            "deletemany" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `deleteMany` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let filter =
                    value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let result = collection.delete_many(filter).await?;
                Ok(single_execution_result(
                    QueryResultSetData::Message {
                        message: "Documents deleted successfully.".to_string(),
                        summary: Some(ResultSummary {
                            rows: Some(result.deleted_count as usize),
                            details: Some(serde_json::to_value(result)?),
                        }),
                    },
                    started_at,
                ))
            }
            "runcommand" => {
                let document =
                    value_to_document(command.document.context("Missing `document` payload.")?)?;
                let result = database.run_command(document).await?;
                Ok(single_execution_result(
                    QueryResultSetData::Documents {
                        documents: vec![document_to_json(result)?],
                        row_count: 1,
                        summary: Some(ResultSummary {
                            rows: Some(1),
                            details: None,
                        }),
                        graph: None,
                    },
                    started_at,
                ))
            }
            "findone" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `findOne` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let filter =
                    value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let result = collection.find_one(filter).await?;
                match result {
                    Some(doc) => Ok(single_execution_result(
                        QueryResultSetData::Documents {
                            documents: vec![document_to_json(doc)?],
                            row_count: 1,
                            summary: Some(ResultSummary {
                                rows: Some(1),
                                details: Some(Value::String(collection_name)),
                            }),
                            graph: None,
                        },
                        started_at,
                    )),
                    None => Ok(single_execution_result(
                        QueryResultSetData::Message {
                            message: "No matching document found.".to_string(),
                            summary: Some(ResultSummary {
                                rows: Some(0),
                                details: Some(Value::String(collection_name)),
                            }),
                        },
                        started_at,
                    )),
                }
            }
            "deleteone" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `deleteOne` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let filter =
                    value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let result = collection.delete_one(filter).await?;
                Ok(single_execution_result(
                    QueryResultSetData::Message {
                        message: format!(
                            "{} document deleted.",
                            result.deleted_count
                        ),
                        summary: Some(ResultSummary {
                            rows: Some(result.deleted_count as usize),
                            details: Some(serde_json::to_value(result)?),
                        }),
                    },
                    started_at,
                ))
            }
            "updatemany" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `updateMany` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let filter =
                    value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let update =
                    value_to_document(command.update.context("Missing `update` payload.")?)?;
                let result = collection.update_many(filter, update).await?;
                Ok(single_execution_result(
                    QueryResultSetData::Message {
                        message: format!(
                            "{} document(s) updated.",
                            result.modified_count
                        ),
                        summary: Some(ResultSummary {
                            rows: Some(result.modified_count as usize),
                            details: Some(serde_json::to_value(result)?),
                        }),
                    },
                    started_at,
                ))
            }
            "countdocuments" => {
                let collection_name = command
                    .collection
                    .context("MongoDB `countDocuments` requires a `collection` field.")?;
                let collection = database.collection::<Document>(&collection_name);
                let filter =
                    value_to_document(command.filter.unwrap_or_else(|| Value::Object(Map::new())))?;
                let count = collection.count_documents(filter).await?;
                Ok(single_execution_result(
                    QueryResultSetData::Message {
                        message: format!("{count} document(s) matched."),
                        summary: Some(ResultSummary {
                            rows: Some(count as usize),
                            details: Some(Value::String(collection_name)),
                        }),
                    },
                    started_at,
                ))
            }
            other => Err(anyhow!("Unsupported MongoDB operation `{other}`.")),
        }
    }
}

impl MongoAdapter {
    async fn client(&self) -> Result<MongoClient> {
        if let Some(client) = MONGO_CLIENT_CACHE.lock().unwrap_or_else(|e| e.into_inner()).get(&self.id).cloned() {
            return Ok(client);
        }

        let client = MongoClient::with_uri_str(&self.connection_string)
            .await
            .context("Failed to connect to MongoDB.")?;

        MONGO_CLIENT_CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(self.id.clone(), client.clone());
        Ok(client)
    }
}

pub(crate) fn invalidate_mongo_pool(connection_id: &str) {
    MONGO_CLIENT_CACHE.lock().unwrap_or_else(|e| e.into_inner()).remove(connection_id);
}

fn value_to_document(value: Value) -> Result<Document> {
    bson::to_document(&value).context("Expected a JSON object document.")
}

fn document_to_json(document: Document) -> Result<Value> {
    serde_json::to_value(document).context("Failed to serialize BSON document.")
}
