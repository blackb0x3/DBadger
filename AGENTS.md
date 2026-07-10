# AGENTS.md

Guidance for AI agents and maintainers working in this repository.

DBadger is a Tauri 2 desktop application with a React/TypeScript frontend and a
Rust backend. The current structure is the result of a stabilization and
restart-to-alpha pass. Future changes should preserve the separation of concerns
described here and should avoid reintroducing large catch-all components or
untested IPC boundaries.

## Repository structure

Top-level files and directories:

- `src/` — React/TypeScript frontend.
- `src-tauri/` — Tauri/Rust backend, app config, capabilities, icons, and Rust
  tests.
- `.github/workflows/` — CI, release, and dependency automation.
- `scripts/` — repository maintenance scripts, including version bumping,
  Monaco worker verification, and the Cargo audit wrapper.
- `ALPHA_RELEASE_READINESS.md` — latest alpha-readiness evidence and known
  manual-smoke limitations.
- `RELEASING.md` — release procedure. Do not version-bump, tag, or publish
  unless explicitly instructed.
- `SECURITY.md` — security posture and dependency/CSP notes.

Frontend layout:

- `src/App.tsx` is the app shell. Keep it thin. It should compose hooks,
  dialogs, layout, command context, and high-level state only.
- `src/components/AppMainLayout.tsx` and `src/components/AppDialogs.tsx` own
  app-level layout/dialog composition extracted from `App.tsx`.
- `src/components/results/` owns result rendering:
  - `ResultsPanel.tsx` is the thin orchestrator.
  - `ResultsToolbar.tsx`, `ResultsTabs.tsx`, `ResultsHeader.tsx`,
    `ResultSetBody.tsx`, `TableResultsView.tsx`, `JsonResultsView.tsx`,
    `GraphResultsView.tsx`, and `LogsView.tsx` are focused views.
  - `useResultsPanelController.ts` contains result-panel orchestration logic.
- `src/components/ResultsPanel.tsx` is only a compatibility re-export. Do not
  add implementation there.
- `src/components/ConnectionManager/` owns connection-form UI and helpers.
- `src/components/QueryTabs.tsx` owns the query-tab strip, Monaco editor
  mounting, per-tab editor view-state cache, editor command bridge attachment,
  and autocomplete prewarm status display.
- `src/components/QueryHistoryToolWindow.tsx`,
  `src/components/QueryHistorySnapshotDialog.tsx`, and
  `src/lib/queryHistory.ts` own local execution history, result snapshots, and
  redacted query/error previews.
- `src/components/*ToolWindow*.tsx` and `src/lib/toolWindows.tsx` own docked
  and floating tool-window presentation, tab movement, and state helpers.
- `src/components/SnippetsToolWindow.tsx`, `src/hooks/useSnippets.ts`, and
  `src/lib/snippets.ts` own user-created query snippets. App snippets persist in
  settings; project snippets persist in `.dbadgersnippets`.
- `src/components/StoredVariablesToolWindow.tsx`, `src/hooks/useStoredVariables.ts`,
  and `src/lib/variables.ts` own reusable query parameters. App variables persist
  in settings; project variables persist in `.dbadgervars`; secret values are
  stored through backend keychain IPC, not in settings or project files.
- `src/components/DiagnosticsLogsToolWindow.tsx`, `src/lib/diagnosticsLogs.ts`,
  `src/lib/logger.ts`, and `src/lib/backendLogListener.ts` own diagnostics-log
  display and frontend/backend log fanout.
- `src/hooks/` owns reusable state/lifecycle hooks. Prefer narrow hooks over
  catch-all hooks:
  - `useWindowClose.ts` for close-confirm lifecycle.
  - `useGlobalKeyboardShortcuts.ts` for keyboard lifecycle.
  - `useAppCommandContext.ts` for stable command context construction.
  - `useCompletionPrewarm.ts` for autocomplete warmup.
  - `useConnections.ts` for connection CRUD, active-connection state, frontend
    schema caching, backend pool clearing, and completion-cache invalidation.
  - `useFileOperations.ts`, `useProjectWorkspace.ts`, and `useProjectSearch.ts`
    for query-file, project-tree, and Find + Replace workflows.
  - `useQueryTabs.ts`, `useQueryExecution.ts`, `useToolWindowManager.ts`,
    `useToasts.ts`, and related hooks for app state domains.
- `src/lib/` owns non-React logic: IPC schemas, settings migrations, command
  bridge, result export, completions, Monaco setup, search, tabs, project files,
  snippets, variables, diagnostics logs, and connection helpers.
- `src/lib/completions.ts` owns module-level autocomplete entities and the
  current connection/load-schema context read by Monaco providers. Clear or
  reset it on connection changes and schema invalidation.
- `src/lib/commands/` owns command registration plus editor/results bridge
  integration (`editorBridge.ts`, `resultsBridge.ts`, and `types.ts`).
- `src/__tests__/` contains frontend tests. Keep regression tests close to the
  behavior being changed. Shared deterministic fixtures live under
  `src/__tests__/fixtures/`.

Backend layout:

- `src-tauri/src/lib.rs` wires Tauri commands and backend modules.
  It also configures Tauri plugins, backend log targets, running-query
  cancellation state, connection-pool invalidation IPC, and keychain-backed
  Stored Variables IPC.
- `src-tauri/src/main.rs` is the binary entrypoint.
- `src-tauri/src/database/` owns database adapters and shared backend result
  types:
  - `mod.rs` for adapter selection, shared adapter traits/helpers, and
    cross-engine connection-pool invalidation.
  - `sql.rs` for SQL/shared PostgreSQL, MySQL/MariaDB, and SQLite behavior.
  - `azure_sql.rs` for Azure SQL / SQL Server behavior.
  - `mongo.rs` for MongoDB behavior.
  - `neo4j.rs` for Neo4j behavior.
  - `parsing.rs` for SQL/script parsing helpers.
  - `types.rs` for shared serialized backend payload types.
- `src-tauri/clippy.toml` and the lint settings in `src-tauri/Cargo.toml`
  enforce strict Rust hygiene. Avoid `unwrap`/`expect`; document rare startup or
  test exceptions.

## Architecture rules to preserve

### Keep result rendering decomposed

Do not collapse `src/components/results/` back into a monolithic panel. New
result behavior should be added to the focused view/controller that owns it.

Table-specific state such as sorting, filtering, selection, pagination, and
virtualization belongs in `TableResultsView.tsx` unless there is a concrete need
to expose it higher. Exports must continue to operate on the complete result
set, not just the visible page.

Large-result behavior is intentionally bounded: the table model receives a
bounded page of rows and uses deferred row data to reduce editor stalls. If this
changes, add performance-oriented regression coverage and verify export
completeness.

### Keep `App.tsx` as composition, not a dumping ground

Do not add dialog implementations, global event lifecycle code, or broad command
construction directly to `App.tsx`. Use or extend the existing focused
components/hooks:

- dialogs: `src/components/*Dialog.tsx` and `AppDialogs.tsx`
- global keyboard: `src/hooks/useGlobalKeyboardShortcuts.ts`
- window close lifecycle: `src/hooks/useWindowClose.ts`
- command context: `src/hooks/useAppCommandContext.ts`

If `App.tsx` starts growing significantly, extract a focused component or hook
for a single concern. Do not create a new catch-all hook that simply hides
unrelated app logic.

### Keep IPC structurally validated

Frontend IPC parsing belongs in `src/lib/ipc.ts`. Graph payloads, result
summaries, and related IPC result variants are validated with Zod schemas before
use. Do not reintroduce unsafe post-parse casts or broad `unknown as Type`
patterns. For any new IPC payload:

1. Add or extend a Zod schema.
2. Derive or align the TypeScript type with that schema.
3. Add positive and malformed-payload tests in `src/__tests__/ipc.test.ts` or a
   focused companion test.
4. Keep serialized field names compatible unless a migration is explicitly
   planned.

### Preserve settings compatibility

Settings currently use schema version `1.0.0`. Legacy numbered settings are
still normalized, including dock-scoped tool-window widths, project Find +
Replace auto-refresh, diagnostics debug console logging, Query History
snapshots, docked Diagnostics Logs and Stored Variables defaults/state,
app-scoped stored variables and snippets, and floating tool-window modal layout
state.

Runtime settings are split across focused app-config stores:
`settings.json` for preferences, `session.json` for session/recent/project
state, `layout.json` for tool-window layout, `query-history.json` for history
entries, `snippets.json` for app snippets, and `variables.json` for app
variables. Prefer the domain-specific save helpers in `src/lib/settings.ts` and
`src/hooks/useAppSettings.ts` rather than rewriting every store for a narrow
state change.

Settings schema migrations run on app startup through `loadAppSettings()`, not
through platform installers. When the stored settings schema semver is older
than the current readable schema, startup load should normalize the settings and
rewrite the split stores at the current schema version.

When changing persisted settings:

1. Add or update versioned normalization/migration in `src/lib/settings.ts`;
   update `src/lib/settingsSchema.ts` only when the settings UI changes.
2. Ensure normal saves and exported settings write the new current version.
3. Update all fixtures/tests that encode persisted state, including query-tab
   and tool-window tests.
4. Keep existing settings versions compatible unless explicitly instructed to
   break compatibility.

Project-scoped libraries are separate from app settings. Stored Variables use
`.dbadgervars`; Snippets use `.dbadgersnippets`. Preserve those file shapes and
add parser/normalization tests for malformed payloads when changing them. These
project metadata files are hidden dotfiles, so Unix Tauri filesystem scope needs
literal file allowances for them. Project open, restore, and root rename flows
must grant scope for only these metadata files before publishing `activeProject`;
do not replace this with broad hidden-file access without a security review.

Connection storage is separate from settings in the app config
`dbadger/connections.json` store (`src/lib/connections.ts`, version 1). Preserve
legacy Azure SQL connection normalization and MySQL SSL mode defaults when
changing connection shapes.

### Preserve tool-window layout semantics

Tool-window dock state stores one optional width per dock. Switching tools
within a dock should preserve that dock width. Moving tools between docks should
keep a sensible width. Floating modal state stores modal geometry, z-order, and
the tab order for tools grouped into that modal. Dragging tab buttons can move
tools between left/right docks, move docked tools into floating modals, move
floating tools back into docks, group tools into existing floating modals, and
reorder tabs within a dock or modal. Changes in this area need regression tests
in `src/__tests__/toolWindows.test.ts`,
`src/__tests__/appMainLayout.test.tsx`, and, when query tabs are affected,
`src/__tests__/useQueryTabs.test.ts`.

Current tool-window ids are `projectFiles`, `databaseSchemas`, `searchResults`,
`queryHistory`, `snippets`, `diagnosticsLogs`, and `storedVariables`. Add new
tool windows through `ToolWindowId`, `TOOL_WINDOW_IDS`, `TOOL_WINDOW_REGISTRY`,
defaults, settings schema, command context, menu commands, and tool-window
tests together.

### Preserve schema and completion cache behavior

`useConnections.ts` caches successful schema loads by connection identity plus
schema node and shares in-flight loads. Failed loads must not be cached. Saving,
deleting, or explicitly refreshing a connection should invalidate the frontend
schema cache, clear backend connection pools through `clear_connection_pool`,
and clear autocomplete cache for that connection.

`src/lib/completions.ts` keeps module-level completion entities and the current
connection context for Monaco providers. Changes to completion traversal,
background loading, or cache invalidation need coverage in
`src/__tests__/completions.test.ts`, `src/__tests__/monacoCompletions.test.ts`,
and/or `src/__tests__/useCompletionPrewarm.test.tsx`.

### Keep Monaco/CSP behavior secure

Monaco worker handling is verified by `scripts/verify-monaco-workers.mjs`, which
runs as part of `npm run build`. Do not add `unsafe-eval` to CSP. If changing
Monaco, Vite, or worker bundling:

- Run `npm run build` and confirm Monaco worker verification passes.
- Smoke-test editor startup/autocomplete when a GUI environment is available.
- Keep CSP changes precise and documented in code or `SECURITY.md`.

### Keep backend errors contextual

Backend adapters should propagate contextual errors rather than silently falling
back after decode/schema failures. This is especially important for schema
fetching and multi-result-set query execution.

Azure SQL row-limit messaging tracks truncation independently per result set and
uses the same row-limit message shape as PostgreSQL/SQLite. Preserve coverage for
empty, below-limit, exact-limit, above-limit, and multiple-result-set cases when
touching query execution.

### Use structured logging without leaking data

Frontend workflow logs should go through `src/lib/logger.ts`; backend logs should
use the Rust `log` facade configured by `tauri-plugin-log`. Avoid direct
`console.*` calls outside the centralized logger.

Log workflow metadata at boundaries: startup/init, settings load/save/export/
reset, connection CRUD/testing/schema loading, query start/cancel/success/
failure, result rendering/export, project/file workflows, command execution,
tool-window changes, snippet import/export/save/delete/tab creation, variable
save/delete/create-missing, Monaco setup, and autocomplete prewarm. Keep payloads
structured and concise: connection id/name/kind, row limit, query length,
result-set count, row counts, elapsed time, selected format, command id,
tool-window id/side/modal id/width/position/size, snippet id/scope/database
kinds/tag count/folder presence, and variable scope/count/secret count.

Never log passwords, client secrets, tokens, private keys, full Mongo URLs, full
Neo4j URIs, raw query text, snippet query text, stored variable values, file
contents, replacement text, or other credential or content payloads. Use the
frontend redaction helpers and backend safe
connection metadata helpers when logging connection information. Preserve
contextual errors, but log only safe metadata around them.

Query History persists raw query text by design, but its previews and stored
error messages are redacted in `src/lib/queryHistory.ts`. Logging must still use
query length or redacted previews only. Keychain IPC for Stored Variables should
log operation status and value length only, not secret references or values.

## How to implement changes

1. Read the relevant files before editing. Do not rely on stale assumptions.
2. Keep changes small and logical. Prefer one concern per commit.
3. Add regression tests for behavior changes. A bug fix without a test should be
   the exception, not the default.
4. Avoid broad rewrites, formatting churn, and unrelated dependency upgrades.
5. Preserve user changes in the working tree. If unrelated local modifications
   exist, leave them alone.
6. Use the existing structure rather than adding parallel abstractions.
7. For performance changes, create or reuse deterministic fixtures and measure
   the behavior being optimized.

## Required local quality gate

Before pushing a change, run the complete local gate:

```sh
npm run lint
npm run build
npm run test
cargo fmt --check --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

For release readiness or packaging changes, also run:

```sh
npx tauri build
```

For dependency work, also run:

```sh
npm audit --audit-level=high
```

Known build note: Vite emits Monaco-related large chunk warnings. These warnings
are currently accepted as non-fatal, but new warnings should not be ignored
without understanding their cause.

## CI and release workflow

Normal CI runs frontend lint/build/tests and Rust fmt/Clippy/tests. Do not push
known-red commits.

The release workflow supports two modes:

- Tag push (`v*`): validates versions, builds all platforms, and publishes a
  GitHub Release.
- Manual `workflow_dispatch`: validates version files, builds and uploads
  platform artifacts, and skips GitHub Release publication.

Use manual dispatch for cross-platform artifact dry runs before any public alpha
release. Do not create tags or publish releases unless the user explicitly asks.

Alpha release artifacts expected from a successful dry run:

- Linux: `.deb`, `.rpm`, `.AppImage`
- Windows: `.msi`, NSIS `.exe`

## Versioning and release boundaries

Version numbers must stay in sync across:

- `package.json`
- `package-lock.json`
- `src-tauri/Cargo.toml`
- `src-tauri/tauri.conf.json`
- DBadger's package entry in `src-tauri/Cargo.lock` when present
- README version badge

Use:

```sh
npm run version:bump <new-version>
```

This command updates the app version records, commits changed version files when
needed, pushes `main`, creates `v<new-version>`, and pushes the tag. Do not run
it unless the user explicitly asks to create a public release.

App settings schema versions are separate from the app release version. When
the persisted settings schema changes, update the schema semver with:

```sh
npm run version:bump:settings <new-settings-schema-version>
```

Do not bump versions, create tags, or publish releases as part of ordinary
implementation work. Those actions require explicit instruction.

## Dependency policy

- Prefer minimal safe upgrades over broad modernization.
- Apply non-breaking patched upgrades first.
- Use `npm audit fix` without `--force` unless explicitly instructed otherwise.
- Do not downgrade or make breaking upgrades only to silence irrelevant
  development-only advisories.
- Document any accepted residual advisory with packaged-runtime impact.
- Keep production high-severity vulnerabilities at zero.

## Testing expectations by area

- Results UI: isolated component tests under `src/__tests__/` for toolbar/table/
  JSON/graph behavior; preserve multi-result-set behavior.
- Large results: use deterministic fixtures in `src/__tests__/fixtures/`;
  verify pagination/filtering scope, export completeness, and render stability.
- Settings/tool windows: migration, dock-width, floating-modal layout, and
  tab-reordering regression tests.
- IPC: positive and malformed-payload tests for every IPC result variant.
- Commands/editor bridge: command registry and bridge tests when changing command
  behavior.
- Connections/schema cache: `src/__tests__/useConnections.test.tsx` for cache
  hits, in-flight sharing, explicit invalidation, and failed-load retry behavior.
- Query tabs/editor bridge: `src/__tests__/useQueryTabs.test.ts`,
  `src/__tests__/queryTabsMemo.test.tsx`, and `src/__tests__/editorBridge.test.ts`
  when changing tab lifecycle, editor commands, selection execution, or view
  state.
- Query History: `src/__tests__/queryHistory.test.ts`,
  `src/__tests__/QueryHistoryToolWindow.test.tsx`, and integration coverage for
  snapshot recording/opening when changing history persistence or redaction.
- Snippets: CRUD/normalization/import/export tests in `src/__tests__/snippets.test.ts`
  and component coverage in `src/__tests__/SnippetsToolWindow.test.tsx`.
- Stored Variables: parameter detection/resolution and persistence coverage in
  `src/__tests__/variables.test.ts`, plus query execution integration coverage
  when changing rewrite or missing-parameter behavior.
- Diagnostics Logs: logger redaction/fanout tests plus
  `src/__tests__/DiagnosticsLogsToolWindow.test.tsx` for UI filtering/copy/clear
  behavior.
- Backend adapters: Rust unit tests for parsing, result shaping, row-limit
  handling, graph accumulation, and connection URL helpers.

## Manual smoke testing

When a GUI session and database credentials are available, smoke-test:

- connection CRUD
- schema loading
- query execution and cancellation
- row-limit messaging
- file workflows
- project search
- result export
- settings migration
- autocomplete
- tool-window docking, floating, persistence, and tab reordering
- query history snapshots
- snippets import/export and new-tab creation
- stored variable resolution, missing-parameter prompts, and secret variable
  storage
- diagnostics logs filtering/copy/clear behavior
- large-result responsiveness

Record unavailable live database environments rather than pretending they were
tested.

## Current alpha-readiness state

See `ALPHA_RELEASE_READINESS.md` for the latest completed readiness pass,
including local gates, clean-clone build, release dry runs, artifact verification,
dependency status, signing status, and live-smoke limitations.
