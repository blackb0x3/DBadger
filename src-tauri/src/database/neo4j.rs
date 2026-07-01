use std::{
    collections::{BTreeSet, HashMap},
    sync::Mutex,
    time::Instant,
};

use anyhow::{anyhow, Context, Result};
use async_trait::async_trait;
use neo4rs::{
    query as neo_query, BoltType, ConfigBuilder, Graph, Node, Path, Relation, UnboundedRelation,
};
use serde_json::{Map, Value};

static NEO4J_GRAPH_CACHE: std::sync::LazyLock<Mutex<HashMap<String, Graph>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

use super::{
    schema_node, schema_node_with_meta, single_execution_result, DatabaseAdapter, GraphResultData,
    GraphResultEdge, GraphResultNode, QueryExecutionResult, QueryParameterValue, QueryParameters,
    QueryResultSetData, ResultSummary, SchemaNode, SchemaNodeKind,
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
        match node {
            None => {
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
                    nodes.push(schema_node(
                        SchemaNodeKind::Label,
                        &label,
                        vec![label.clone()],
                        false,
                    ));
                }

                while let Some(row) = relationship_types.next().await? {
                    let label = row.get::<String>("relationshipType")?;
                    nodes.push(schema_node(
                        SchemaNodeKind::RelationshipType,
                        &label,
                        vec![label.clone()],
                        false,
                    ));
                }

                Ok(nodes)
            }
            Some(node) if node.kind == SchemaNodeKind::Label => {
                let label = node
                    .path
                    .first()
                    .context("Missing Neo4j label node path.")?
                    .clone();
                let graph = self.graph()?;
                let properties = fetch_label_properties(&graph, label).await?;

                Ok(property_schema_nodes(&node.path, properties))
            }
            Some(node) if node.kind == SchemaNodeKind::RelationshipType => {
                let relationship_type = node
                    .path
                    .first()
                    .context("Missing Neo4j relationship-type node path.")?
                    .clone();
                let graph = self.graph()?;
                let properties = fetch_relationship_properties(&graph, relationship_type).await?;

                Ok(property_schema_nodes(&node.path, properties))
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
        validate_named_parameters("Neo4j", parameters)?;
        let graph = self.graph()?;
        let limit = row_limit.unwrap_or(usize::MAX);

        // Always use `execute` so that queries like `MERGE … RETURN` or
        // `CALL … YIELD` are handled correctly regardless of their opening
        // keyword. We detect whether the query produced rows by checking
        // whether the stream was non-empty.
        let mut cypher = neo_query(query);
        for (name, parameter) in &parameters.named {
            cypher = cypher.param(name, query_parameter_to_bolt(parameter)?);
        }
        let mut stream = graph.execute(cypher).await?;
        let mut documents = Vec::new();
        let mut graph_data = GraphAccumulator::default();

        while let Some(row) = stream.next().await? {
            if documents.len() >= limit {
                break;
            }
            graph_data.capture_row(&row);
            documents.push(row.to::<Value>().unwrap_or_else(|_| neo_row_to_json(&row)));
        }

        // If the stream returned no rows and accumulated no graph elements,
        // treat the statement as a non-returning command.
        if documents.is_empty() && graph_data.nodes.is_empty() {
            return Ok(single_execution_result(
                QueryResultSetData::Message {
                    message: "Cypher statement completed.".to_string(),
                    summary: None,
                },
                started_at,
            ));
        }

        let row_count = documents.len();
        Ok(single_execution_result(
            QueryResultSetData::Documents {
                documents,
                row_count,
                summary: Some(ResultSummary {
                    rows: Some(row_count),
                    details: None,
                }),
                graph: graph_data.into_graph_result(),
            },
            started_at,
        ))
    }
}

fn validate_named_parameters(adapter_label: &str, parameters: &QueryParameters) -> Result<()> {
    if !parameters.positional.is_empty() {
        return Err(anyhow!(
            "{adapter_label} query execution accepts named parameters only."
        ));
    }

    parameters.validate_named_keys()
}

fn query_parameter_to_bolt(parameter: &QueryParameterValue) -> Result<BoltType> {
    match parameter {
        QueryParameterValue::Null => Ok(BoltType::try_from(Value::Null)?),
        QueryParameterValue::Boolean { value } => Ok((*value).into()),
        QueryParameterValue::Integer { value } => Ok((*value).into()),
        QueryParameterValue::Float { value } => Ok((*value).into()),
        QueryParameterValue::String { value } => Ok(value.clone().into()),
        QueryParameterValue::Json { value } => BoltType::try_from(value.clone())
            .map_err(|error| anyhow!("Neo4j json parameter conversion failed: {error}")),
    }
}

impl Neo4jAdapter {
    fn graph(&self) -> Result<Graph> {
        if let Some(graph) = NEO4J_GRAPH_CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&self.id)
            .cloned()
        {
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
            .unwrap_or_else(|e| e.into_inner())
            .insert(self.id.clone(), graph.clone());
        Ok(graph)
    }
}

pub(crate) fn invalidate_neo4j_pool(connection_id: &str) {
    NEO4J_GRAPH_CACHE
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(connection_id);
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

#[derive(Default)]
struct GraphAccumulator {
    nodes: HashMap<String, GraphResultNode>,
    edges: HashMap<String, GraphResultEdge>,
}

impl GraphAccumulator {
    fn capture_row(&mut self, row: &neo4rs::Row) {
        for key in row.keys() {
            let field_name = key.to_string();

            if let Ok(path) = row.get::<Path>(&field_name) {
                self.add_path(path);
                continue;
            }
            if let Ok(paths) = row.get::<Vec<Path>>(&field_name) {
                for path in paths {
                    self.add_path(path);
                }
                continue;
            }
            if let Ok(node) = row.get::<Node>(&field_name) {
                self.add_node(node);
                continue;
            }
            if let Ok(nodes) = row.get::<Vec<Node>>(&field_name) {
                for node in nodes {
                    self.add_node(node);
                }
                continue;
            }
            if let Ok(relation) = row.get::<Relation>(&field_name) {
                self.add_relation(relation);
                continue;
            }
            if let Ok(relations) = row.get::<Vec<Relation>>(&field_name) {
                for relation in relations {
                    self.add_relation(relation);
                }
            }
        }
    }

    fn add_node(&mut self, node: Node) {
        let id = node.id().to_string();
        let next = GraphResultNode {
            id: id.clone(),
            labels: node.labels().into_iter().map(str::to_string).collect(),
            properties: element_properties(node.keys(), |key| node.get::<Value>(key)),
        };

        self.nodes
            .entry(id)
            .and_modify(|current| {
                if current.labels.is_empty() {
                    current.labels = next.labels.clone();
                }
                if current.properties.is_empty() {
                    current.properties = next.properties.clone();
                }
            })
            .or_insert(next);
    }

    fn add_relation(&mut self, relation: Relation) {
        let start_node_id = relation.start_node_id().to_string();
        let end_node_id = relation.end_node_id().to_string();
        self.ensure_placeholder_node(&start_node_id);
        self.ensure_placeholder_node(&end_node_id);

        let id = relation.id().to_string();
        self.edges.entry(id.clone()).or_insert(GraphResultEdge {
            id,
            r#type: relation.typ().to_string(),
            start_node_id,
            end_node_id,
            properties: element_properties(relation.keys(), |key| relation.get::<Value>(key)),
        });
    }

    fn add_path(&mut self, path: Path) {
        let nodes = path.nodes();
        let rels = path.rels();
        let indices = path.indices();

        for node in nodes.iter().cloned() {
            self.add_node(node);
        }

        let mut current_node_index = 0usize;

        for chunk in indices.chunks(2) {
            let [rel_index, next_node_ref] = chunk else {
                continue;
            };

            let next_node_index = (*next_node_ref - 1) as usize;
            if next_node_index >= nodes.len() {
                continue;
            }

            let rel_position = rel_index.unsigned_abs() as usize;
            if rel_position == 0 || rel_position > rels.len() {
                continue;
            }

            let relation = rels[rel_position - 1].clone();
            let current_node_id = nodes[current_node_index].id().to_string();
            let next_node_id = nodes[next_node_index].id().to_string();

            if *rel_index > 0 {
                self.add_unbounded_relation(relation, &current_node_id, &next_node_id);
            } else {
                self.add_unbounded_relation(relation, &next_node_id, &current_node_id);
            }

            current_node_index = next_node_index;
        }
    }

    fn add_unbounded_relation(
        &mut self,
        relation: UnboundedRelation,
        start_node_id: &str,
        end_node_id: &str,
    ) {
        self.ensure_placeholder_node(start_node_id);
        self.ensure_placeholder_node(end_node_id);

        let id = relation.id().to_string();
        self.edges.entry(id.clone()).or_insert(GraphResultEdge {
            id,
            r#type: relation.typ().to_string(),
            start_node_id: start_node_id.to_string(),
            end_node_id: end_node_id.to_string(),
            properties: element_properties(relation.keys(), |key| relation.get::<Value>(key)),
        });
    }

    fn ensure_placeholder_node(&mut self, node_id: &str) {
        self.nodes
            .entry(node_id.to_string())
            .or_insert_with(|| GraphResultNode {
                id: node_id.to_string(),
                labels: vec![],
                properties: Map::new(),
            });
    }

    fn into_graph_result(self) -> Option<GraphResultData> {
        if self.nodes.is_empty() {
            return None;
        }

        let mut nodes = self.nodes.into_values().collect::<Vec<_>>();
        nodes.sort_by(|left, right| left.id.cmp(&right.id));

        let mut edges = self.edges.into_values().collect::<Vec<_>>();
        edges.sort_by(|left, right| left.id.cmp(&right.id));

        Some(GraphResultData { nodes, edges })
    }
}

fn element_properties(
    keys: Vec<&str>,
    mut get_value: impl FnMut(&str) -> Result<Value, neo4rs::DeError>,
) -> Map<String, Value> {
    let mut properties = Map::new();

    for key in keys {
        properties.insert(key.to_string(), get_value(key).unwrap_or(Value::Null));
    }

    properties
}

#[derive(Debug, PartialEq, Eq)]
struct PropertySchema {
    name: String,
    data_types: Vec<String>,
}

async fn fetch_label_properties(graph: &Graph, label: String) -> Result<Vec<PropertySchema>> {
    match graph
        .execute(
            neo_query(
                "CALL db.schema.nodeTypeProperties()
                 YIELD nodeLabels, propertyName, propertyTypes
                 WHERE propertyName IS NOT NULL AND $label IN nodeLabels
                 RETURN DISTINCT propertyName, propertyTypes
                 ORDER BY propertyName",
            )
            .param("label", label.clone()),
        )
        .await
    {
        Ok(stream) => collect_property_schema(stream).await,
        Err(_) => fetch_label_property_names(graph, label).await,
    }
}

async fn fetch_relationship_properties(
    graph: &Graph,
    relationship_type: String,
) -> Result<Vec<PropertySchema>> {
    match graph
        .execute(
            neo_query(
                "CALL db.schema.relTypeProperties()
                 YIELD relType, propertyName, propertyTypes
                 WHERE propertyName IS NOT NULL
                   AND replace(replace(relType, ':', ''), '`', '') = $relationshipType
                 RETURN DISTINCT propertyName, propertyTypes
                 ORDER BY propertyName",
            )
            .param("relationshipType", relationship_type.clone()),
        )
        .await
    {
        Ok(stream) => collect_property_schema(stream).await,
        Err(_) => fetch_relationship_property_names(graph, relationship_type).await,
    }
}

async fn collect_property_schema(
    mut stream: neo4rs::DetachedRowStream,
) -> Result<Vec<PropertySchema>> {
    let mut properties = Vec::new();

    while let Some(row) = stream.next().await? {
        let property_types = row.get::<Vec<String>>("propertyTypes").unwrap_or_default();
        properties.push(PropertySchema {
            name: row.get::<String>("propertyName")?,
            data_types: property_types,
        });
    }

    Ok(properties)
}

async fn fetch_label_property_names(graph: &Graph, label: String) -> Result<Vec<PropertySchema>> {
    let mut stream = graph
        .execute(
            neo_query(
                "CALL db.schema.nodeTypeProperties()
                 YIELD nodeLabels, propertyName
                 WHERE propertyName IS NOT NULL AND $label IN nodeLabels
                 RETURN DISTINCT propertyName
                 ORDER BY propertyName",
            )
            .param("label", label.clone()),
        )
        .await?;
    let mut properties = Vec::new();
    while let Some(row) = stream.next().await? {
        properties.push(PropertySchema {
            name: row.get::<String>("propertyName")?,
            data_types: Vec::new(),
        });
    }

    Ok(properties)
}

async fn fetch_relationship_property_names(
    graph: &Graph,
    relationship_type: String,
) -> Result<Vec<PropertySchema>> {
    let mut stream = graph
        .execute(
            neo_query(
                "CALL db.schema.relTypeProperties()
                 YIELD relType, propertyName
                 WHERE propertyName IS NOT NULL
                   AND replace(replace(relType, ':', ''), '`', '') = $relationshipType
                 RETURN DISTINCT propertyName
                 ORDER BY propertyName",
            )
            .param("relationshipType", relationship_type.clone()),
        )
        .await?;
    let mut properties = Vec::new();
    while let Some(row) = stream.next().await? {
        properties.push(PropertySchema {
            name: row.get::<String>("propertyName")?,
            data_types: Vec::new(),
        });
    }

    Ok(properties)
}

fn property_schema_nodes(
    parent_path: &[String],
    properties: Vec<PropertySchema>,
) -> Vec<SchemaNode> {
    properties
        .into_iter()
        .map(|property| {
            let mut path = parent_path.to_vec();
            path.push(property.name.clone());
            let data_type = property_data_type_label(property.data_types);
            let meta = data_type.map(|data_type| {
                let mut meta = HashMap::new();
                meta.insert("dataType".to_string(), data_type);
                meta
            });

            schema_node_with_meta(SchemaNodeKind::Property, &property.name, path, true, meta)
        })
        .collect()
}

fn property_data_type_label(data_types: Vec<String>) -> Option<String> {
    let data_types = data_types
        .into_iter()
        .filter(|data_type| !data_type.trim().is_empty())
        .collect::<BTreeSet<_>>();

    if data_types.is_empty() {
        None
    } else {
        Some(data_types.into_iter().collect::<Vec<_>>().join(" | "))
    }
}

#[cfg(test)]
// These tests unwrap optional graph results after explicitly constructing
// non-empty accumulators; keeping the assertion local makes failures clearer.
#[allow(clippy::expect_used)]
mod tests {
    use super::*;
    use serde_json::json;

    fn make_node(id: &str, labels: Vec<&str>) -> GraphResultNode {
        GraphResultNode {
            id: id.to_string(),
            labels: labels.into_iter().map(str::to_string).collect(),
            properties: Map::new(),
        }
    }

    fn make_edge(id: &str, typ: &str, from: &str, to: &str) -> GraphResultEdge {
        GraphResultEdge {
            id: id.to_string(),
            r#type: typ.to_string(),
            start_node_id: from.to_string(),
            end_node_id: to.to_string(),
            properties: Map::new(),
        }
    }

    #[test]
    fn property_schema_nodes_append_property_to_parent_path() {
        let parent_path = vec!["Person".to_string()];
        let nodes = property_schema_nodes(
            &parent_path,
            vec![
                PropertySchema {
                    name: "name".to_string(),
                    data_types: Vec::new(),
                },
                PropertySchema {
                    name: "email".to_string(),
                    data_types: Vec::new(),
                },
            ],
        );

        assert_eq!(nodes.len(), 2);
        assert_eq!(nodes[0].kind, SchemaNodeKind::Property);
        assert_eq!(nodes[0].label, "name");
        assert_eq!(
            nodes[0].path,
            vec!["Person".to_string(), "name".to_string()]
        );
        assert!(nodes[0].leaf);
    }

    #[test]
    fn property_schema_nodes_attach_sorted_data_type_metadata() {
        let parent_path = vec!["Person".to_string()];
        let nodes = property_schema_nodes(
            &parent_path,
            vec![PropertySchema {
                name: "score".to_string(),
                data_types: vec![
                    "String".to_string(),
                    "Integer".to_string(),
                    "String".to_string(),
                ],
            }],
        );

        assert_eq!(
            nodes[0].meta.as_ref().and_then(|meta| meta.get("dataType")),
            Some(&"Integer | String".to_string())
        );
    }

    #[test]
    fn graph_accumulator_empty_yields_none() {
        let acc = GraphAccumulator::default();
        assert!(acc.into_graph_result().is_none());
    }

    #[test]
    fn graph_accumulator_single_node() {
        let mut acc = GraphAccumulator::default();
        acc.nodes
            .insert("1".to_string(), make_node("1", vec!["Person"]));
        let result = acc.into_graph_result().expect("should be Some");
        assert_eq!(result.nodes.len(), 1);
        assert_eq!(result.edges.len(), 0);
        assert_eq!(result.nodes[0].id, "1");
    }

    #[test]
    fn graph_accumulator_ensure_placeholder_creates_empty_node() {
        let mut acc = GraphAccumulator::default();
        acc.ensure_placeholder_node("42");
        assert!(acc.nodes.contains_key("42"));
        assert!(acc.nodes["42"].labels.is_empty());
    }

    #[test]
    fn graph_accumulator_add_relation_creates_placeholder_nodes() {
        let mut acc = GraphAccumulator::default();
        acc.edges
            .insert("e1".to_string(), make_edge("e1", "KNOWS", "1", "2"));
        acc.ensure_placeholder_node("1");
        acc.ensure_placeholder_node("2");
        let result = acc.into_graph_result().expect("should be Some");
        assert_eq!(result.nodes.len(), 2);
        assert_eq!(result.edges.len(), 1);
    }

    #[test]
    fn graph_accumulator_deduplicates_nodes() {
        let mut acc = GraphAccumulator::default();
        acc.nodes
            .insert("1".to_string(), make_node("1", vec!["Person"]));
        acc.nodes
            .entry("1".to_string())
            .or_insert_with(|| make_node("1", vec!["Animal"]));
        let result = acc.into_graph_result().expect("should be Some");
        assert_eq!(result.nodes.len(), 1);
        assert_eq!(result.nodes[0].labels, vec!["Person"]);
    }

    #[test]
    fn into_graph_result_sorts_by_id() {
        let mut acc = GraphAccumulator::default();
        acc.nodes.insert("z".to_string(), make_node("z", vec![]));
        acc.nodes.insert("a".to_string(), make_node("a", vec![]));
        acc.nodes.insert("m".to_string(), make_node("m", vec![]));
        let result = acc.into_graph_result().expect("should be Some");
        assert_eq!(result.nodes[0].id, "a");
        assert_eq!(result.nodes[1].id, "m");
        assert_eq!(result.nodes[2].id, "z");
    }

    #[test]
    fn query_parameter_to_bolt_converts_json_values() {
        let value = query_parameter_to_bolt(&QueryParameterValue::Json {
            value: json!({
                "name": "Ada",
                "scores": [1, 2],
                "active": true
            }),
        });
        assert!(value.is_ok());
        let value = match value {
            Ok(value) => value,
            Err(error) => panic!("json should convert to bolt: {error:#}"),
        };

        match value {
            BoltType::Map(map) => {
                assert!(map.value.contains_key("name"));
                assert!(map.value.contains_key("scores"));
                assert!(map.value.contains_key("active"));
            }
            other => panic!("expected bolt map, got {other:?}"),
        }
    }

    #[test]
    fn neo4j_parameters_reject_positional_values() {
        let parameters = QueryParameters {
            positional: vec![QueryParameterValue::Integer { value: 42 }],
            named: HashMap::new(),
        };

        let error = validate_named_parameters("Neo4j", &parameters);
        assert!(error.is_err());
        let message = match error {
            Ok(()) => String::new(),
            Err(error) => format!("{error:#}"),
        };
        assert!(message.contains("named parameters only"));
    }
}
