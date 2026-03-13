use std::{collections::HashMap, sync::Mutex, time::Instant};

use anyhow::{Context, Result};
use async_trait::async_trait;
use neo4rs::{query as neo_query, ConfigBuilder, Graph};
use serde_json::{Map, Value};

static NEO4J_GRAPH_CACHE: std::sync::LazyLock<Mutex<HashMap<String, Graph>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

use super::{
    schema_node, single_execution_result, DatabaseAdapter, QueryExecutionResult,
    QueryResultSetData, ResultSummary, SchemaNode,
};

pub(crate) struct Neo4jAdapter {
    pub(crate) id: String,
    pub(crate) uri: String,
    pub(crate) username: String,
    pub(crate) password: String,
    pub(crate) database: Option<String>,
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

    async fn execute_query(&self, query: &str, row_limit: Option<usize>) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        let graph = self.graph()?;
        let limit = row_limit.unwrap_or(usize::MAX);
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
                if documents.len() >= limit {
                    break;
                }
                documents.push(row.to::<Value>().unwrap_or_else(|_| neo_row_to_json(&row)));
            }
            let row_count = documents.len();

            return Ok(single_execution_result(
                QueryResultSetData::Documents {
                    documents,
                    row_count,
                    summary: Some(ResultSummary {
                        rows: Some(row_count),
                        details: None,
                    }),
                },
                started_at,
            ));
        }

        graph.run(neo_query(query)).await?;
        Ok(single_execution_result(
            QueryResultSetData::Message {
                message: "Cypher statement completed.".to_string(),
                summary: None,
            },
            started_at,
        ))
    }
}

impl Neo4jAdapter {
    fn graph(&self) -> Result<Graph> {
        if let Some(graph) = NEO4J_GRAPH_CACHE.lock().unwrap().get(&self.id).cloned() {
            return Ok(graph);
        }

        let mut builder = ConfigBuilder::default()
            .uri(&self.uri)
            .user(&self.username)
            .password(&self.password);
        if let Some(database_name) = &self.database {
            builder = builder.db(database_name.as_str());
        }

        let graph = Graph::connect(builder.build()?).context("Failed to connect to Neo4j.")?;
        NEO4J_GRAPH_CACHE
            .lock()
            .unwrap()
            .insert(self.id.clone(), graph.clone());
        Ok(graph)
    }
}

pub(crate) fn invalidate_neo4j_pool(connection_id: &str) {
    NEO4J_GRAPH_CACHE.lock().unwrap().remove(connection_id);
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
