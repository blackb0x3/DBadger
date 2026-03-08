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
- Result rendering:
  - table/grid for SQL-family databases
  - JSON tree + structured preview for MongoDB/Neo4j
- SQL table metadata improvements:
  - SQL result columns now carry stable keys, type names, and nullability where available
  - duplicate SQL column names are preserved instead of collapsing
- Resizable split-pane layout
- Tailwind-based dark styling
- Rust backend abstracted behind a shared adapter trait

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

## Recommended next steps

Recommended order of work:

1. Build a lightweight app settings system.
   - Create a real settings page or settings surface.
   - Persist user-level preferences locally.
   - This should become the natural home for tab-switching behavior, toast preferences if needed, and future UX options.

2. Introduce a toast system and remove inline status messaging where it does not belong.
   - Connection save/test/delete feedback should use toasts.
   - Reuse the same mechanism for app-wide success/error/info messages.
   - Avoid scattering status boxes across components.

3. Improve editor execution behavior.
   - If the editor has a selection, execute only the selected text.
   - If there is no selection, execute the full editor contents.
   - Be careful with Monaco APIs and tab state.
   - Preserve the current frontend/backend split: selection logic in React, execution in Rust.

4. Add keyboard-driven tab navigation.
   - Implement `Ctrl+Tab`.
   - Support configurable switching behavior:
     - normal cycle
     - previously viewed tab
   - Persist the chosen mode in settings.

5. Rework the connection manager for schema visibility preferences.
   - Add a per-connection option for showing only `dbo` by default versus loading additional schemas.
   - Adjust Azure SQL schema fetching accordingly.
   - Make `dbo` the default visible schema for Azure SQL connections unless the connection config says otherwise.

6. Clean up UI polish issues.
   - Fix white dropdown styling so selects visually match the dark theme.
   - Remove the tiny visual gap between editor/results sections.
   - Make results table headers fully opaque.
   - Rework the main header, remove the old action buttons, and add an app logo.

## Constraints to preserve

- Keep frontend logic in React.
- Keep DB operations in the Rust backend.
- Use Tauri `invoke` for frontend/backend calls.
- Keep everything local-only.
- Preserve the adapter-style backend design so adding more databases remains straightforward.
- Do not revert working Azure SQL / Entra support.
- Do not regress connection persistence or Tauri capability behavior.

## Working assumptions

- The current codebase is the source of truth.
- Build on the existing architecture instead of replacing it wholesale.
- The app now has real user-tested Azure SQL support, so future changes must preserve that workflow.
- UI polish matters. The user is paying attention to visual consistency and interaction quality, not just backend capability.

## First step when resuming

Start by reading:

- `src/App.tsx`
- `src/components/ConnectionManager.tsx`
- `src/components/QueryTabs.tsx`
- `src/components/ResultsPanel.tsx`
- `src/components/SchemaBrowser.tsx`
- `src/styles.css`
- `src-tauri/src/database.rs`

Then inspect `git status` and continue from the highest-value unfinished area, with a strong bias toward:

- settings infrastructure
- toast infrastructure
- editor execution UX
- tab switching behavior
- Azure SQL schema filtering defaults
