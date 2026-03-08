# DBadger Continuation Prompt

You are continuing work on `~/workspace/blackbox/DBadger`.

This is no longer a blank Tauri scaffold. A first-pass foundation has already been implemented and currently compiles successfully with:

- `npm run build`
- `cargo check`

## Current state

The app is a Tauri v2 + React + TypeScript desktop database workbench inspired by DataGrip.

Implemented so far:

- Connection manager UI with create/edit/delete/test flows
- Local connection persistence via Tauri fs API to `AppConfig/dbadger/connections.json`
- Supported connection types:
  - PostgreSQL
  - SQLite
  - MongoDB
  - Neo4j
- Lazy schema browser with per-database hierarchy
- Monaco editor with multiple tabs
- Language modes:
  - SQL for PostgreSQL/SQLite
  - JSON for MongoDB command documents
  - Custom Cypher language registration for Neo4j
- Query execution through Tauri IPC
- Result rendering:
  - table/grid for SQL
  - JSON tree + structured preview for MongoDB/Neo4j
- Resizable split-pane layout
- Tailwind-based dark styling
- Rust backend abstracted behind a shared adapter trait

## Important files

Frontend:

- `src/App.tsx`
- `src/types.ts`
- `src/styles.css`
- `src/lib/connections.ts`
- `src/lib/query.ts`
- `src/lib/monaco.ts`
- `src/components/ConnectionManager.tsx`
- `src/components/SchemaBrowser.tsx`
- `src/components/QueryTabs.tsx`
- `src/components/ResultsPanel.tsx`
- `src/components/SplitPane.tsx`
- `src/components/JsonTree.tsx`

Backend:

- `src-tauri/src/lib.rs`
- `src-tauri/src/database.rs`
- `src-tauri/capabilities/default.json`
- `src-tauri/Cargo.toml`

## Backend behavior details

Rust commands currently exposed over IPC:

- `test_connection`
- `fetch_schema`
- `execute_query`

Adapter coverage:

- PostgreSQL and SQLite use `sqlx`
- MongoDB uses `mongodb`
- Neo4j uses `neo4rs`

Notes:

- SQL execution currently uses `sqlx` Any-based execution for PostgreSQL and SQLite.
- MongoDB query execution currently expects a JSON command document, not mongo shell JavaScript.
- Neo4j execution expects Cypher text and returns JSON-serializable rows.

## Known limitations / next likely improvements

The foundation is in place, but this is still a first pass. The next meaningful work should focus on product depth rather than more scaffold code.

Priority areas:

1. Improve SQL result fidelity.
   - The current SQL path uses `sqlx` Any values and best-effort scalar conversion.
   - Complex types, richer metadata, and database-specific formatting can be improved.

2. Make schema interactions more useful.
   - Clicking schema items should open query templates or previews.
   - Add node icons, better metadata, and more granular lazy loading.

3. Expand MongoDB execution.
   - Support a richer operation set and possibly a friendlier editor-side command format.
   - Consider validation and example templates per operation.

4. Expand Neo4j result handling.
   - Better graph-aware rendering for nodes, relationships, and paths.
   - Preserve labels/types and surface graph metadata more explicitly.

5. Add app-level polish.
   - Better empty states, connection errors, loading states, and keyboard shortcuts.
   - Persist editor tabs/session state locally.

6. Add real verification.
   - There are no integration tests against live databases yet.
   - If continuing, prefer validating against real PostgreSQL, SQLite, MongoDB, and Neo4j instances.

## Constraints to preserve

- Keep frontend logic in React.
- Keep DB operations in the Rust backend.
- Use Tauri `invoke` for frontend/backend calls.
- Keep everything local-only.
- Preserve the adapter-style backend design so adding more databases remains straightforward.

## Working assumptions

- The current codebase is the source of truth, not the original scaffold prompt.
- Do not revert the existing foundation unless explicitly asked.
- Build on the current architecture rather than replacing it wholesale.

## First step when resuming

Start by reading:

- `src/App.tsx`
- `src-tauri/src/database.rs`
- `src/lib/connections.ts`

Then inspect `git status` and continue from the highest-value unfinished area, with a bias toward improving execution fidelity and schema/result usability.
