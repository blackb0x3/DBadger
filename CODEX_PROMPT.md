# Project: DBadger — a DataGrip-inspired cross-platform database tool

The repo is at `~/workspace/blackbox/DBadger`. The app has been scaffolded using `npm create tauri-app@latest` with the `react-ts` template and Tauri v2.

## Goal

Build the foundation of a desktop database management tool similar to JetBrains DataGrip, supporting both SQL and NoSQL databases.

## Core features to implement in this first pass

### 1. Connection Manager

A dialog/panel to create, edit, save, and delete database connections. Store connection configs locally (JSON file via Tauri's fs API). Supported databases:

- **SQL:** PostgreSQL, SQLite
- **NoSQL:** MongoDB, Neo4j

The connection form should adapt its fields based on the selected database type (e.g. connection string for MongoDB, bolt URI for Neo4j, host/port/db for PostgreSQL, file path for SQLite).

### 2. Schema/Structure Browser

A tree view sidebar. Adapt the hierarchy to the database type:

- **SQL:** connections → databases → schemas → tables/views/functions
- **MongoDB:** connections → databases → collections
- **Neo4j:** connections → node labels / relationship types

Expand nodes lazily.

### 3. Query Editor

Integrate Monaco Editor with multiple tabs. Language mode per tab based on the active connection:

- SQL syntax highlighting for PostgreSQL/SQLite
- JavaScript/JSON mode for MongoDB queries
- Cypher syntax highlighting for Neo4j

### 4. Query Execution

Execute queries from the editor against the active connection via the Rust backend. Display results in a tabular data grid for SQL, and a JSON tree/table hybrid view for document and graph results.

### 5. Layout

Split-pane layout: schema browser on the left, editor + results stacked vertically on the right. Resizable panes.

## Tech stack

- **Frontend:** React 18+ with TypeScript, Monaco Editor (`@monaco-editor/react`), TanStack Table for result grids
- **Backend:** Tauri v2 (Rust) with:
  - `sqlx` crate (runtime-tokio) for PostgreSQL and SQLite
  - `mongodb` crate for MongoDB
  - `neo4rs` crate for Neo4j
- **Styling:** Tailwind CSS with a dark theme by default

## Constraints

- Use Tauri IPC (`invoke`) for all frontend↔backend communication
- No remote/cloud services — everything runs locally
- Keep the Rust backend focused on DB operations; all UI logic stays in React
- Abstract the backend behind a unified trait/interface so adding new database types later is straightforward
