# DBadger Continuation Prompt

You are continuing work on `~/workspace/blackbox/DBadger`.

This is an actively developed Tauri v2 + React + TypeScript desktop database workbench. It is no longer a scaffold. The project currently builds successfully with:

- `npm run build`
- `cargo check`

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
- Resizable split-pane layout
- Tailwind-based dark styling
- Rust backend abstracted behind a shared adapter trait
- Lightweight settings surface
  - tab switching mode preference is persisted for future `Ctrl+Tab` behavior
  - editor word-wrap preference is persisted and applied live
- Toast system
  - connection save/test/delete feedback now uses toasts
  - app-level storage/settings failures also surface through toasts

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
- `src/components/SettingsPanel.tsx`
- `src/components/ToastViewport.tsx`
- `src/components/JsonTree.tsx`

Backend:

- `src-tauri/src/lib.rs`
- `src-tauri/src/database.rs`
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

- PostgreSQL and SQLite still use `sqlx` Any-based execution.
- Azure SQL uses `tiberius` with either SQL auth or Entra token-based auth, depending on the saved connection mode.
- MongoDB query execution expects a JSON command document, not mongo shell JavaScript.
- Neo4j execution expects Cypher text and returns JSON-serializable rows.
- SQL-family execution now returns a bundled payload:
  - zero or more result sets
  - a logs collection
  - total execution time
- PostgreSQL/SQLite multi-statement scripts are split and executed statement-by-statement on the same connection.
- Azure SQL can surface multiple native result sets from a single statement or script.

## Product direction

The next work should focus on product depth, UX polish, and practical workflow improvements rather than adding more database engines.

The current user has explicitly requested the following ideas be represented and prioritized:

- Settings page to configure application options
- Fix dropdown coloring so selects are black like the text inputs, not white
- `Ctrl+Tab` support for switching editor tabs
- Two tab-switching modes:
  - cycle normally
  - swap to previously viewed tab, similar to window switching behavior
- Run highlighted text in the editor as its own query
- If nothing is highlighted, run all statements
- Rework the header:
  - remove the `Connections` and `New tab` buttons from the current header area
  - include a new app logo
- Fix the tiny pixel gap between the results header row and the lower edge of the editor section
- Make the results header row fully opaque, not transparent
- Navigator should show only the `dbo` schema by default for a connection
- Other schemas should be optional
- Add a connection-manager setting to configure this schema visibility behavior
- Start showing toasts for app messages instead of bolting status text into existing panels
- The current actions-panel message inside the connection manager should become a toast
- `Ctrl+Enter` should be equivalent to pressing `Run query`
- When SQL returns multiple result sets, show each as a separate results tab
- The results area should also contain a dedicated logs tab similar to DataGrip

## Recommended next steps

Recommended order of work:

1. Add keyboard-driven tab navigation.
   - Implement `Ctrl+Tab`.
   - Support configurable switching behavior:
     - normal cycle
     - previously viewed tab
   - Persist the chosen mode in settings.

2. Rework the connection manager for schema visibility preferences.
   - Add a per-connection option for showing only `dbo` by default versus loading additional schemas.
   - Adjust Azure SQL schema fetching accordingly.
   - Make `dbo` the default visible schema for Azure SQL connections unless the connection config says otherwise.

3. Clean up UI polish issues.
   - Fix white dropdown styling so selects visually match the dark theme.
   - Remove the tiny visual gap between editor/results sections.
   - Make results table headers fully opaque.
   - Rework the main header, remove the old action buttons, and add an app logo.

Completed recently:

- settings infrastructure
- toast infrastructure
- selected-text/full-editor execution behavior
- `Ctrl+Enter` execution shortcut
- multi-result SQL rendering with a dedicated logs tab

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

## Working assumptions

- The current codebase is the source of truth.
- Build on the existing architecture instead of replacing it wholesale.
- The app now has real user-tested Azure SQL support, so future changes must preserve that workflow.
- UI polish matters. The user is paying attention to visual consistency and interaction quality, not just backend capability.
- The next highest-value unfinished area is tab navigation, not more storage/toast/editor groundwork.

## First step when resuming

Start by reading:

- `src/App.tsx`
- `src/components/ConnectionManager.tsx`
- `src/components/QueryTabs.tsx`
- `src/components/ResultsPanel.tsx`
- `src/components/SettingsPanel.tsx`
- `src/components/ToastViewport.tsx`
- `src/components/SchemaBrowser.tsx`
- `src/styles.css`
- `src-tauri/src/database.rs`

Then inspect `git status` and continue from the highest-value unfinished area, with a strong bias toward:

- tab switching behavior
- Azure SQL schema filtering defaults
- remaining visual polish
