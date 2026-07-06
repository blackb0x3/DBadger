# DBadger Alpha Release Readiness

Date: 2026-07-04

This report covers the latest completed alpha-readiness checks on `main`
through commit `392c1a2`. Later commits through `a86d66c` are not covered by
this readiness pass and need a fresh local gate plus release dry run before any
public alpha publication. Version numbers remain aligned at `0.1.0` in
`package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.

## Automated gates

- Working tree before the report update: clean
- `npm ci`: passed, 0 vulnerabilities
- Frontend lint/build/tests: passed
  - `npm run lint`
  - `npm run build`
  - `npm run test`
  - 46 test files, 409 tests
  - Monaco worker verification passed as part of `npm run build`
- Rust gate: passed
  - `cargo fmt --check --manifest-path src-tauri/Cargo.toml`
  - `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`
  - `cargo test --manifest-path src-tauri/Cargo.toml`
  - 60 Rust unit tests
- Local Tauri production build from this workspace: passed
  - `npx tauri build`
  - Linux `.deb`: `dbadger_0.1.0_amd64.deb` (18,041,078 bytes)
  - Linux `.rpm`: `dbadger-0.1.0-1.x86_64.rpm` (18,040,286 bytes)
  - Linux `.AppImage`: `dbadger_0.1.0_amd64.AppImage` (96,147,960 bytes)
- GitHub CI on `392c1a2`: passed
  - CI run: <https://github.com/blackb0x3/DBadger/actions/runs/28711975235>

## Release dry run

No new release workflow dry run was dispatched for commit
`392c1a2` during this refresh. The latest existing manual release dry run remains
successful:

<https://github.com/blackb0x3/DBadger/actions/runs/28290167890>

- Trigger: `workflow_dispatch`
- Commit: `00d0560`
- Created: 2026-06-27T13:09:44Z
- GitHub Release publication: skipped as intended
- Version/tag publication: no version bump and no tag created
- Result: passed

The earlier dry-run evidence remains the latest remote packaging coverage for
Windows. This 2026-07-04 refresh verified local Linux packaging only.

## Platform scope

DBadger alpha releases are now scoped to Linux and Windows only. macOS release
support is a known limitation and is tracked in
<https://github.com/blackb0x3/DBadger/issues/61>. macOS is deferred until Apple
Developer signing/notarization credentials and a macOS smoke-test path are
available.

## Dependency and advisory status

- `npm audit --audit-level=high`: passed, 0 vulnerabilities
- High-severity production vulnerabilities: none known from `npm audit`
- Accepted residual advisories: none recorded for production runtime
- Existing build note: Vite reports large Monaco-related chunks during
  production builds; this is a bundle-size warning, not a failed gate.
- Additional build note: `npx tauri build` reported Rolldown plugin timing
  diagnostics for the frontend prebuild; this was informational and did not fail
  the build.

## Database coverage

Live database smoke testing was limited by the available local environment:

| Engine/tool | Live smoke status |
| --- | --- |
| SQLite | No `sqlite3` CLI available in this shell |
| PostgreSQL | No `psql` CLI or live credentials available |
| MySQL | No `mysql` CLI or live credentials available |
| MongoDB | No `mongosh` CLI or live credentials available |
| Neo4j | No `cypher-shell` CLI or live credentials available |
| Azure SQL / SQL Server | `sqlcmd` is available, but no live credentials were present |

Automated adapter and regression coverage passed for the engines represented in
the test suites, including Azure SQL row-limit reporting, SQL parsing, SQLite URL
construction, MongoDB parameter handling and schema inference, Neo4j graph
accumulation, IPC validation, settings migration, floating tool-window layout,
autocomplete fixtures, result rendering, exports, diagnostics logs, snippets,
stored variables, and large-result table pagination behavior.

## Manual smoke status

Manual GUI and live-database smoke tests were not completed during this
command-only refresh. A GUI session appears to be available in the shell
environment, but no interactive app smoke pass was performed, and no live
database credentials/instances were available. The following areas remain
candidates for hands-on validation before publishing a public alpha:

- connection CRUD against live databases
- schema loading against live databases
- query execution and cancellation against live databases
- row-limit messaging in live query sessions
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
- large-result responsiveness in an installed app

## Signing status

- Linux artifacts: unsigned
- Windows artifacts: unsigned unless signing secrets are configured in GitHub
  Actions
- No signing credentials were supplied in this environment.

## Release boundary

Alpha readiness checks stopped before version selection, version bumping,
tagging, release workflow dispatch for `392c1a2`, or publication. Commits after
`392c1a2` remain outside this verified readiness evidence. Choosing the alpha
version, running a fresh Linux/Windows release dry run, and publishing the
release remain explicit follow-up decisions.
