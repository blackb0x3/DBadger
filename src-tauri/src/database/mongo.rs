use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    sync::Mutex,
    time::Instant,
};

use anyhow::{anyhow, Context, Result};
use async_trait::async_trait;
use futures::TryStreamExt;
use mongodb::{
    bson::{self, Bson, Document},
    Client as MongoClient,
};
use serde::Deserialize;
use serde_json::{Map, Value};

static MONGO_CLIENT_CACHE: std::sync::LazyLock<Mutex<HashMap<String, MongoClient>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

use super::{
    schema_node, schema_node_with_meta, single_execution_result, DatabaseAdapter,
    QueryExecutionResult, QueryParameterValue, QueryParameters, QueryResultSetData, ResultSummary,
    SchemaNode, SchemaNodeKind,
};

const MONGO_FIELD_SAMPLE_LIMIT: i64 = 50;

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
                    .map(|name| {
                        schema_node(SchemaNodeKind::Database, &name, vec![name.clone()], false)
                    })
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
                            false,
                        )
                    })
                    .collect())
            }
            Some(node) if node.kind == SchemaNodeKind::Collection => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing MongoDB database node path.")?;
                let collection_name = node
                    .path
                    .get(1)
                    .context("Missing MongoDB collection node path.")?;
                let collection = client
                    .database(database_name)
                    .collection::<Document>(collection_name);
                let mut cursor = collection
                    .find(Document::new())
                    .limit(MONGO_FIELD_SAMPLE_LIMIT)
                    .await?;
                let mut documents = Vec::new();
                while let Some(document) = cursor.try_next().await? {
                    documents.push(document);
                }

                Ok(infer_document_fields(&documents)
                    .into_iter()
                    .map(|field| {
                        let mut meta = HashMap::new();
                        meta.insert("dataType".to_string(), field.data_type);
                        schema_node_with_meta(
                            SchemaNodeKind::Field,
                            &field.path,
                            vec![
                                database_name.clone(),
                                collection_name.clone(),
                                field.path.clone(),
                            ],
                            true,
                            Some(meta),
                        )
                    })
                    .collect())
            }
            Some(_) => Ok(vec![]),
        }
    }

    async fn execute_query(
        &self,
        query: &str,
        row_limit: Option<usize>,
        parameters: &QueryParameters,
    ) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        validate_named_parameters("MongoDB", parameters)?;
        let client = self.client().await?;
        let command_value: Value =
            serde_json::from_str(query).context("MongoDB queries must be valid JSON documents.")?;
        let command_value = resolve_mongo_parameters(command_value, parameters)?;
        let command: MongoCommand = serde_json::from_value(command_value)
            .context("MongoDB queries must be valid command documents.")?;

        let database_name = command
            .database
            .or_else(|| self.default_database.clone())
            .context(
            "MongoDB queries require a `database` field or a default database on the connection.",
        )?;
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
                let cursor = collection.find(filter).limit(effective_limit).await?;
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
                        message: format!("{} document deleted.", result.deleted_count),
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
                        message: format!("{} document(s) updated.", result.modified_count),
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
        if let Some(client) = MONGO_CLIENT_CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&self.id)
            .cloned()
        {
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
    MONGO_CLIENT_CACHE
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(connection_id);
}

fn value_to_document(value: Value) -> Result<Document> {
    bson::to_document(&value).context("Expected a JSON object document.")
}

fn document_to_json(document: Document) -> Result<Value> {
    serde_json::to_value(document).context("Failed to serialize BSON document.")
}

fn validate_named_parameters(adapter_label: &str, parameters: &QueryParameters) -> Result<()> {
    if !parameters.positional.is_empty() {
        return Err(anyhow!(
            "{adapter_label} query execution accepts named parameters only."
        ));
    }

    parameters.validate_named_keys()
}

fn resolve_mongo_parameters(value: Value, parameters: &QueryParameters) -> Result<Value> {
    match value {
        Value::Array(values) => values
            .into_iter()
            .map(|value| resolve_mongo_parameters(value, parameters))
            .collect(),
        Value::Object(map) if is_mongo_parameter_placeholder(&map) => {
            let name = map
                .get("$param")
                .and_then(Value::as_str)
                .context("MongoDB `$param` placeholders require a string parameter name.")?;
            let parameter = parameters
                .named
                .get(name)
                .ok_or_else(|| anyhow!("Missing MongoDB query parameter `{name}`."))?;
            query_parameter_to_json(parameter)
        }
        Value::Object(map) => map
            .into_iter()
            .map(|(key, value)| {
                Ok((
                    key,
                    resolve_mongo_parameters(value, parameters)
                        .with_context(|| "Failed to resolve MongoDB query parameter.")?,
                ))
            })
            .collect::<Result<Map<String, Value>>>()
            .map(Value::Object),
        other => Ok(other),
    }
}

fn is_mongo_parameter_placeholder(map: &Map<String, Value>) -> bool {
    map.len() == 1 && map.contains_key("$param")
}

fn query_parameter_to_json(parameter: &QueryParameterValue) -> Result<Value> {
    match parameter {
        QueryParameterValue::Null => Ok(Value::Null),
        QueryParameterValue::Boolean { value } => Ok(Value::Bool(*value)),
        QueryParameterValue::Integer { value } => Ok(Value::Number((*value).into())),
        QueryParameterValue::Float { value } => serde_json::Number::from_f64(*value)
            .map(Value::Number)
            .context("Float query parameters must be finite."),
        QueryParameterValue::String { value } => Ok(Value::String(value.clone())),
        QueryParameterValue::Json { value } => Ok(value.clone()),
    }
}

#[derive(Debug, PartialEq, Eq)]
struct DocumentFieldSchema {
    path: String,
    data_type: String,
}

#[derive(Default)]
struct FieldTypeAccumulator {
    scalar_types: BTreeSet<String>,
    array_element_types: BTreeSet<String>,
}

impl FieldTypeAccumulator {
    fn insert_scalar(&mut self, data_type: String) {
        self.scalar_types.insert(data_type);
    }

    fn insert_array_elements(&mut self, data_types: BTreeSet<String>) {
        self.array_element_types.extend(data_types);
    }

    fn data_type_label(self) -> String {
        let mut data_types = self.scalar_types;
        if !self.array_element_types.is_empty() {
            data_types.insert(format!(
                "array<{}>",
                self.array_element_types
                    .into_iter()
                    .collect::<Vec<_>>()
                    .join(" | ")
            ));
        }

        data_types.into_iter().collect::<Vec<_>>().join(" | ")
    }
}

fn infer_document_fields(documents: &[Document]) -> Vec<DocumentFieldSchema> {
    let mut fields: BTreeMap<String, FieldTypeAccumulator> = BTreeMap::new();

    for document in documents {
        collect_document_fields(document, "", &mut fields);
    }

    fields
        .into_iter()
        .map(|(path, accumulator)| DocumentFieldSchema {
            path,
            data_type: accumulator.data_type_label(),
        })
        .collect()
}

fn collect_document_fields(
    document: &Document,
    prefix: &str,
    fields: &mut BTreeMap<String, FieldTypeAccumulator>,
) {
    for (key, value) in document {
        let path = if prefix.is_empty() {
            key.to_string()
        } else {
            format!("{prefix}.{key}")
        };
        collect_bson_field(value, &path, fields);
    }
}

fn collect_bson_field(
    value: &Bson,
    path: &str,
    fields: &mut BTreeMap<String, FieldTypeAccumulator>,
) {
    match value {
        Bson::Document(document) if !document.is_empty() => {
            collect_document_fields(document, path, fields);
        }
        Bson::Document(_) => {
            insert_field_type(fields, path, "object".to_string());
        }
        Bson::Array(values) => {
            let mut element_types = BTreeSet::new();
            for value in values {
                match value {
                    Bson::Document(document) if !document.is_empty() => {
                        collect_document_fields(document, path, fields);
                    }
                    Bson::Document(_) => {
                        element_types.insert("object".to_string());
                    }
                    other => {
                        element_types.insert(bson_type_label(other).to_string());
                    }
                }
            }
            if !element_types.is_empty() {
                insert_array_field_types(fields, path, element_types);
            }
        }
        _ => {
            insert_field_type(fields, path, bson_type_label(value).to_string());
        }
    }
}

fn insert_field_type(
    fields: &mut BTreeMap<String, FieldTypeAccumulator>,
    path: &str,
    data_type: String,
) {
    fields
        .entry(path.to_string())
        .or_default()
        .insert_scalar(data_type);
}

fn insert_array_field_types(
    fields: &mut BTreeMap<String, FieldTypeAccumulator>,
    path: &str,
    data_types: BTreeSet<String>,
) {
    fields
        .entry(path.to_string())
        .or_default()
        .insert_array_elements(data_types);
}

fn bson_type_label(value: &Bson) -> &'static str {
    match value {
        Bson::Double(_) => "double",
        Bson::String(_) => "string",
        Bson::Array(_) => "array",
        Bson::Document(_) => "object",
        Bson::Boolean(_) => "boolean",
        Bson::Null => "null",
        Bson::RegularExpression(_) => "regex",
        Bson::JavaScriptCode(_) | Bson::JavaScriptCodeWithScope(_) => "javascript",
        Bson::Int32(_) => "int32",
        Bson::Int64(_) => "int64",
        Bson::Timestamp(_) => "timestamp",
        Bson::Binary(_) => "binary",
        Bson::ObjectId(_) => "objectId",
        Bson::DateTime(_) => "date",
        Bson::Symbol(_) => "symbol",
        Bson::Decimal128(_) => "decimal128",
        Bson::Undefined => "undefined",
        Bson::MaxKey => "maxKey",
        Bson::MinKey => "minKey",
        _ => "unknown",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use mongodb::bson::doc;
    use serde_json::json;

    #[test]
    fn infer_document_fields_deduplicates_sorts_paths_and_types() {
        let documents = vec![
            doc! {
                "name": "Ada",
                "customer": { "email": "ada@example.com", "tier": "gold" },
                "orders": [{ "total": 12 }, { "status": "paid" }],
            },
            doc! {
                "name": "Grace",
                "customer": { "email": "grace@example.com" },
                "active": true,
            },
        ];

        assert_eq!(
            infer_document_fields(&documents),
            vec![
                DocumentFieldSchema {
                    path: "active".to_string(),
                    data_type: "boolean".to_string(),
                },
                DocumentFieldSchema {
                    path: "customer.email".to_string(),
                    data_type: "string".to_string(),
                },
                DocumentFieldSchema {
                    path: "customer.tier".to_string(),
                    data_type: "string".to_string(),
                },
                DocumentFieldSchema {
                    path: "name".to_string(),
                    data_type: "string".to_string(),
                },
                DocumentFieldSchema {
                    path: "orders.status".to_string(),
                    data_type: "string".to_string(),
                },
                DocumentFieldSchema {
                    path: "orders.total".to_string(),
                    data_type: "int32".to_string(),
                },
            ]
        );
    }

    #[test]
    fn infer_document_fields_keeps_empty_documents_and_scalar_arrays() {
        let documents = vec![doc! {
            "empty": {},
            "tags": ["a", "b"],
        }];

        assert_eq!(
            infer_document_fields(&documents),
            vec![
                DocumentFieldSchema {
                    path: "empty".to_string(),
                    data_type: "object".to_string(),
                },
                DocumentFieldSchema {
                    path: "tags".to_string(),
                    data_type: "array<string>".to_string(),
                },
            ]
        );
    }

    #[test]
    fn infer_document_fields_renders_sampled_union_types_deterministically() {
        let documents = vec![
            doc! {
                "count": 1,
                "externalId": mongodb::bson::oid::ObjectId::new(),
                "values": [1, "two"],
            },
            doc! {
                "count": Bson::Null,
                "externalId": "legacy",
                "values": [true],
            },
        ];

        assert_eq!(
            infer_document_fields(&documents),
            vec![
                DocumentFieldSchema {
                    path: "count".to_string(),
                    data_type: "int32 | null".to_string(),
                },
                DocumentFieldSchema {
                    path: "externalId".to_string(),
                    data_type: "objectId | string".to_string(),
                },
                DocumentFieldSchema {
                    path: "values".to_string(),
                    data_type: "array<boolean | int32 | string>".to_string(),
                },
            ]
        );
    }

    #[test]
    fn resolve_mongo_parameters_replaces_nested_placeholders() {
        let parameters = QueryParameters {
            positional: Vec::new(),
            named: HashMap::from([
                (
                    "customerId".to_string(),
                    QueryParameterValue::String {
                        value: "cust-1".to_string(),
                    },
                ),
                (
                    "minimumAge".to_string(),
                    QueryParameterValue::Integer { value: 21 },
                ),
                (
                    "profile".to_string(),
                    QueryParameterValue::Json {
                        value: json!({ "active": true, "tags": ["alpha"] }),
                    },
                ),
            ]),
        };

        let resolved = resolve_mongo_parameters(
            json!({
                "operation": "find",
                "filter": {
                    "customerId": { "$param": "customerId" },
                    "age": { "$gte": { "$param": "minimumAge" } },
                    "profile": { "$param": "profile" }
                }
            }),
            &parameters,
        );
        assert!(resolved.is_ok());
        let resolved = match resolved {
            Ok(value) => value,
            Err(error) => panic!("placeholders should resolve: {error:#}"),
        };

        assert_eq!(
            resolved,
            json!({
                "operation": "find",
                "filter": {
                    "customerId": "cust-1",
                    "age": { "$gte": 21 },
                    "profile": { "active": true, "tags": ["alpha"] }
                }
            })
        );
    }

    #[test]
    fn resolve_mongo_parameters_reports_missing_parameter_without_values() {
        let parameters = QueryParameters {
            positional: Vec::new(),
            named: HashMap::from([(
                "secret".to_string(),
                QueryParameterValue::String {
                    value: "do-not-log".to_string(),
                },
            )]),
        };

        let error =
            resolve_mongo_parameters(json!({ "filter": { "$param": "missing" } }), &parameters);
        assert!(error.is_err());
        let message = match error {
            Ok(_) => String::new(),
            Err(error) => format!("{error:#}"),
        };
        assert!(message.contains("Missing MongoDB query parameter"));
        assert!(!message.contains("do-not-log"));
    }
}
