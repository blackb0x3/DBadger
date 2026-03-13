# DBadger Continuation Prompt

You are continuing work on `~/workspace/blackbox/DBadger`.

This is an actively developed Tauri v2 + React + TypeScript desktop database workbench. It is well past scaffold stage. The project currently builds and verifies successfully with:

- `npm run build`
- `npm run test` (Vitest — 31 tests)
- `npm run lint` (ESLint with react-hooks plugin)
- `cd src-tauri && cargo check && cargo test` (11 Rust tests)

## Current product state

DBadger is a local-only desktop database workbench inspired by tools like DataGrip.

Implemented so far:

- Connection manager UI with create/edit/delete/test flows
- Local connection persistence via Tauri fs API to `AppConfig/dbadger/connections.json`
- Local app settings persistence via Tauri fs API to `AppConfig/dbadger/settings.json`
- Tauri fs capabilities configured for app config persistence
- Supported connection types:
  - PostgreSQL
  - SQLite
  - MongoDB
  - Neo4j
  - Azure SQL
- Azure SQL authentication modes:
  - SQL login
  - Microsoft Entra via developer tools (`az login` / `azd auth login`)
  - Microsoft Entra service principal
  - Microsoft Entra managed identity
- Lazy schema browser with per-connection hierarchy
- Monaco editor with multiple tabs
- Language modes:
  - SQL for PostgreSQL, SQLite, and Azure SQL
  - JSON for MongoDB command documents
  - Custom Cypher language registration for Neo4j
- Query execution through Tauri IPC
- Editor execution UX:
  - run selected text if the editor selection is non-empty
  - otherwise run the full editor contents
  - `Ctrl+Enter` triggers the same execution path as the Run button
- Keyboard tab switching:
  - `Ctrl+Tab` / `Cmd+Tab` support is implemented
  - tab switching mode is persisted in settings
  - `cycle` mode moves left-to-right through open tabs
  - `lastViewed` mode behaves like a held modifier switcher:
    - one press swaps to the previous tab
    - repeated presses while the modifier is held walk backward through recent tab history
    - the original tab remains part of that held-switch cycle
- Result rendering:
  - table/grid for SQL-family databases
  - JSON tree + structured preview for MongoDB/Neo4j
- SQL result workflows:
  - SQL executions can return multiple result sets
  - result sets render as tabs inside the results panel
  - a dedicated `Logs` tab shows per-statement execution/log output
- SQL table metadata improvements:
  - SQL result columns now carry stable keys, type names, and nullability where available
  - duplicate SQL column names are preserved instead of collapsing
- Azure SQL schema visibility preferences:
  - Azure SQL connections now store a per-connection `schemaVisibility` setting
  - the default is `dboOnly`
  - Azure schema browsing returns only `dbo` by default when present
  - if `dbo` is absent, schema browsing falls back to all user schemas instead of showing an empty navigator
  - the connection manager exposes `dboOnly` versus `all` for Azure SQL connections
- Resizable split-pane layout
- Tailwind-based dark styling
- Rust backend abstracted behind a shared adapter trait with concrete per-adapter fields (no `unreachable!()`)
- Rust database module split into `src-tauri/src/database/` directory (mod.rs, sql.rs, azure_sql.rs, mongo.rs, neo4j.rs, parsing.rs)
- Content Security Policy configured in tauri.conf.json
- React error boundaries around workspace and results panel
- ESLint with react-hooks plugin
- Vitest test suite with unit tests for tab utilities, connection persistence, and settings persistence
- Runtime JSON validation for persisted connections and settings files
- Lightweight settings surface:
  - tab switching mode preference is persisted and applied live
  - editor word-wrap preference is persisted and applied live
- Toast system:
  - connection save/test/delete feedback uses toasts
  - app-level storage/settings failures surface through toasts
- UI polish completed recently:
  - select controls now render with dark styling instead of white native dropdown chrome
  - the editor/results split seam is visually tightened
  - results headers are fully opaque
  - the main header was simplified, with the old top-level `Connections` and `New tab` actions removed

## What has been validated

The current user has confirmed all of the following are working:

- creating a connection
- saving a connection
- reconnecting to a saved connection
- Azure SQL authentication
- running basic Azure SQL queries

Do not treat Azure SQL support as speculative. It exists and has been manually tested.

## Important files

Frontend:

- `src/App.tsx` — top-level component, delegates to custom hooks
- `src/types.ts`
- `src/styles.css`
- `src/hooks/useToasts.ts` — toast state and handlers
- `src/hooks/useAppSettings.ts` — settings persistence
- `src/hooks/useConnections.ts` — connection CRUD and schema loading
- `src/hooks/useQueryTabs.ts` — tab management, results, running state, keyboard shortcuts
- `src/lib/connections.ts` — connection JSON persistence with runtime validation
- `src/lib/query.ts` — query tab factory and language helpers
- `src/lib/settings.ts` — settings JSON persistence with runtime validation
- `src/lib/tabs.ts` — pure tab utility functions
- `src/lib/monaco.ts`
- `src/components/ConnectionManager.tsx`
- `src/components/SchemaBrowser.tsx`
- `src/components/QueryTabs.tsx`
- `src/components/ResultsPanel.tsx`
- `src/components/SplitPane.tsx`
- `src/components/SettingsPanel.tsx`
- `src/components/ToastViewport.tsx`
- `src/components/ErrorBoundary.tsx`
- `src/components/JsonTree.tsx`

Tests:

- `src/__tests__/tabs.test.ts`
- `src/__tests__/connections.test.ts`
- `src/__tests__/settings.test.ts`

Config:

- `vitest.config.ts`
- `eslint.config.js`

Backend:

- `src-tauri/src/lib.rs`
- `src-tauri/src/database/mod.rs` — shared types, adapter trait, `adapter_for()`, helpers
- `src-tauri/src/database/sql.rs` — PostgreSQL and SQLite adapter
- `src-tauri/src/database/azure_sql.rs` — Azure SQL adapter with Entra auth
- `src-tauri/src/database/mongo.rs` — MongoDB adapter
- `src-tauri/src/database/neo4j.rs` — Neo4j adapter
- `src-tauri/src/database/parsing.rs` — SQL statement splitter with tests
- `src-tauri/capabilities/default.json`
- `src-tauri/Cargo.toml`

Project prompt / continuation file:

- `CODEX_PROMPT.md`

## Backend behavior details

Rust commands exposed over IPC:

- `test_connection`
- `fetch_schema`
- `execute_query`

Adapter coverage:

- PostgreSQL and SQLite use `sqlx`
- MongoDB uses `mongodb`
- Neo4j uses `neo4rs`
- Azure SQL uses `tiberius`

Notes:

- The Rust backend is split into `src-tauri/src/database/` with per-adapter modules.
- Each adapter struct stores concrete fields (not the full `ConnectionConfig` enum).
- `adapter_for()` in `mod.rs` destructures `ConnectionConfig` and builds the appropriate adapter.
- PostgreSQL and SQLite still use `sqlx` Any-based execution.
- Azure SQL uses `tiberius` with either SQL auth or Entra token-based auth, depending on the saved connection mode.
- MongoDB query execution expects a JSON command document, not mongo shell JavaScript.
- Neo4j execution expects Cypher text and returns JSON-serializable rows.
- SQL-family execution returns a bundled payload: zero or more result sets, a logs collection, and total execution time.
- PostgreSQL/SQLite multi-statement scripts are split by `split_sql_statements` (in `parsing.rs`) and executed statement-by-statement.
- Azure SQL can surface multiple native result sets from a single statement or script.
- Column dedup logic is shared via `build_columns()` in `mod.rs`.

## Product direction

The next work should focus on product depth, workflow refinement, and regression resistance rather than adding more database engines.

The foundational UX items from the prior roadmap are now complete:

- settings surface
- toast system
- selected-text execution
- `Ctrl+Enter`
- multi-result SQL tabs with logs
- keyboard tab switching
- Azure SQL `dbo`-first schema visibility
- select styling / split seam / opaque results header polish

## Recommended next steps

Recommended order of work:

1. Improve navigator and connection workflow depth.
   - Add an explicit refresh affordance to the schema browser.
   - Consider search/filter within the navigator for large schemas.
   - Revisit whether connection edits should preserve some expansion state instead of resetting the entire tree.

2. Add query workflow features.
   - Query history
   - saved snippets / scratchpads
   - better per-tab connection affordances
   - improved result export / copy flows

3. Expand test coverage.
   - Add frontend coverage for `Ctrl+Tab` mode behavior (`cycle` and `lastViewed`).
   - Add coverage for Azure SQL connection normalization (legacy connections).
   - Add backend coverage for Azure schema filtering defaults where practical.

4. Phase C deferred items (architecture improvements).
   - Connection pooling — reuse pools/clients via Tauri managed state
   - ID-based IPC — pass connection IDs instead of full configs
   - Structured errors — replace `.map_err(|e| e.to_string())` with typed errors
   - Row virtualisation — `@tanstack/react-virtual` for large result sets
   - Per-tab Monaco state preservation
   - Replace `row.values[index].kind` (sqlx internals) with public API
   - Row limits / streaming — configurable LIMIT or paginated fetching
   - Missing MongoDB operations (deleteOne, findOne, countDocuments, updateMany)
   - Split ConnectionManager.tsx into directory with field components
   - Runtime validation of IPC `invoke<T>()` responses

## Constraints to preserve

- Keep frontend logic in React.
- Keep DB operations in the Rust backend.
- Use Tauri `invoke` for frontend/backend calls.
- Keep everything local-only.
- Preserve the adapter-style backend design so adding more databases remains straightforward.
- Do not revert working Azure SQL / Entra support.
- Do not regress connection persistence or Tauri capability behavior.
- Reuse the settings and toast systems instead of introducing one-off preference/message patterns.
- Preserve the bundled multi-result SQL execution contract unless frontend and backend are intentionally revised together.
- Preserve the new Azure SQL schema visibility contract unless frontend and backend are intentionally revised together.

## Working assumptions

- The current codebase is the source of truth.
- Build on the existing architecture instead of replacing it wholesale.
- The app now has real user-tested Azure SQL support, so future changes must preserve that workflow.
- UI polish still matters, but the next highest-value work is now testability and workflow depth.
- There may be local untracked files in the worktree; inspect status before making assumptions.

## First step when resuming

Start by reading:

- `src/App.tsx`
- `src/hooks/useQueryTabs.ts`
- `src/hooks/useConnections.ts`
- `src/types.ts`
- `src/components/ConnectionManager.tsx`
- `src/components/SchemaBrowser.tsx`
- `src/components/QueryTabs.tsx`
- `src/components/ResultsPanel.tsx`
- `src-tauri/src/database/mod.rs`

Then inspect `git status` and continue from the highest-value unfinished area, with a strong bias toward:

- navigator refresh/search workflow improvements
- practical query workflow features
- expanding test coverage
