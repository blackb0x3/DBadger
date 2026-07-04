# DBadger Alpha Release Readiness

Date: 2026-06-27

This report covers the restart-to-alpha readiness checks completed on `main`
through commit `021467b`.

## Automated gates

- Clean clone: `/tmp/dbadger-alpha-gate`
- `npm ci`: passed, 0 vulnerabilities
- Frontend lint/build/tests: passed
  - `npm run lint`
  - `npm run build`
  - `npm run test`
  - 26 test files, 222 tests
- Rust gate: passed
  - `cargo fmt --check --manifest-path src-tauri/Cargo.toml`
  - `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`
  - `cargo test --manifest-path src-tauri/Cargo.toml`
  - 39 Rust unit tests
- Local Tauri production build from the clean clone: passed
  - Linux `.deb`: `dbadger_0.1.0_amd64.deb`
  - Linux `.rpm`: `dbadger-0.1.0-1.x86_64.rpm`
  - Linux `.AppImage`: `dbadger_0.1.0_amd64.AppImage`
- GitHub CI on `021467b`: passed
  - CI run: <https://github.com/blackb0x3/DBadger/actions/runs/28289267443>
  - Dependabot Updates run: <https://github.com/blackb0x3/DBadger/actions/runs/28289301057>

## Cross-platform release dry run

Release workflow dry run:
<https://github.com/blackb0x3/DBadger/actions/runs/28289344446>

- Trigger: `workflow_dispatch`
- Artifact label: `alpha-dry-run-021467b`
- GitHub Release publication: skipped as intended
- Version/tag publication: no version bump and no tag created
- Result: passed

Artifacts verified by downloading the workflow outputs:

| Platform | Artifact(s) |
| --- | --- |
| Linux | `dbadger_0.1.0_amd64.deb`, `dbadger-0.1.0-1.x86_64.rpm`, `dbadger_0.1.0_amd64.AppImage` |
| macOS | `dbadger_0.1.0_aarch64.dmg` |
| Windows | `dbadger_0.1.0_x64_en-US.msi`, `dbadger_0.1.0_x64-setup.exe` |

The dry run exposed GitHub annotations for `actions/upload-artifact@v4`
targeting Node 20 while being forced onto Node 24. The release workflow has
therefore been updated to use Node 24-native artifact actions:
`actions/upload-artifact@v7` and `actions/download-artifact@v8`.

## Dependency and advisory status

- `npm audit --audit-level=high`: passed, 0 vulnerabilities
- High-severity production vulnerabilities: none known from `npm audit`
- Accepted residual advisories: none recorded for production runtime
- Existing build note: Vite reports large Monaco-related chunks during
  production builds; this is a bundle-size warning, not a failed gate.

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
construction, Neo4j graph accumulation, IPC validation, settings migration,
floating tool-window layout, autocomplete fixtures, result rendering, exports,
and large-result table pagination behavior.

## Manual smoke status

Manual GUI and live-database smoke tests were not completed in this headless
workspace because no GUI session and no database credentials/instances were
available. The following areas remain candidates for hands-on validation before
publishing a public alpha:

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
- large-result responsiveness in an installed app

## Signing status

- Linux artifacts: unsigned
- macOS artifacts: unsigned unless signing secrets are configured in GitHub
  Actions
- Windows artifacts: unsigned unless signing secrets are configured in GitHub
  Actions
- No signing credentials were supplied in this environment.

## Release boundary

Alpha readiness checks stopped before version selection, version bumping,
tagging, or publication. Choosing the alpha version and publishing the release
remain explicit follow-up decisions.
