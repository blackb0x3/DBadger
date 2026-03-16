# DBadger

DBadger is a desktop query workbench for SQL, document, and graph databases built with Tauri, React, and TypeScript.

## Query Results

DBadger can render query results in multiple formats depending on the result shape:

- `table` for row-and-column data
- `json` for structured document output
- `graph` for Neo4j results that include graph entities

CSV remains an export action from table-compatible results via the existing `Copy CSV` button.

### Neo4j Graph View Limitation

The Neo4j graph view currently extracts graph data only when Cypher results return `Node`, `Relationship`, `Path`, or arrays of those values directly in the result row. If graph entities are nested inside custom map/list structures after additional Cypher reshaping, they will still appear in JSON view but may not populate the graph view.

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
