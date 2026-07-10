<div align="center">
  <img src="src-tauri/icons/icon.png" alt="DBadger" width="128" />
  <h1>DBadger</h1>

  [![CI](https://github.com/blackb0x3/DBadger/actions/workflows/ci.yml/badge.svg)](https://github.com/blackb0x3/DBadger/actions/workflows/ci.yml)
  [![Version](https://img.shields.io/badge/version-0.1.0--alpha-blue)](https://github.com/blackb0x3/DBadger/releases)
  [![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20Windows-lightgrey)](#download)
</div>

A desktop query workbench for SQL, document, and graph databases. DBadger lets you connect to multiple database engines from a single window, write and execute queries in a Monaco-powered editor, and explore results as a table, JSON tree, or interactive graph — without sending your credentials to a cloud service.

---

## Supported databases

| Database    | Engine             | Query language | Notes                                           |
|-------------|--------------------|-----------------|-------------------------------------------------|
| PostgreSQL  | sqlx               | SQL             | SSL support                                     |
| MySQL / MariaDB | sqlx           | SQL             | SSL mode support                               |
| SQLite      | sqlx               | SQL             | File-based; open any `.db` / `.sqlite` file     |
| MongoDB     | mongodb            | JSON commands   | Extended JSON command documents                  |
| Neo4j       | neo4rs             | Cypher          | Graph result visualisation included             |
| Azure SQL   | tiberius           | T-SQL           | SQL login, Microsoft Entra developer, service principal, managed identity |

---

## Features

### Query editor

- Monaco editor (the same engine as VS Code) with syntax highlighting for SQL, Cypher, and JSON
- Schema-aware autocomplete for SQL objects, MongoDB collections/fields, and Neo4j labels, relationship types, and properties
- Multi-statement script execution with per-statement timing and a dedicated Logs tab
- Run full script or run selected text — `Ctrl+Enter` / `Cmd+Enter`
- Stored Variables resolve reusable query parameters from app, project, tab, and session scopes; secret values can be kept in the OS keychain
- Configurable word wrap, line numbers, minimap, font ligatures, font size, and tab size

### Result views

- **Table** — virtualised, paginated grid with sortable/filterable columns, row numbers, and optional SQL type annotations
- **JSON** — collapsible tree for document and Cypher results
- **Graph** — node-and-edge visualisation for Neo4j queries that return `Node`, `Relationship`, or `Path` values
- Query History keeps local execution snapshots with status, timing, row counts, result previews, and one-click scratch-tab recreation

### Export

- Copy result set as CSV or export CSV/JSON to file; exports include the complete result set, not only the visible page
- CSV exports neutralize spreadsheet formula prefixes in cell values
- Export app settings as a backup

### Schema browser

- Lazy-loaded tree of tables, views, functions, stored procedures, collections, labels, and relationship types
- Column, MongoDB field, and Neo4j property nodes include data type details when available
- Cached schema trees reduce repeat fetches, with per-connection refresh/invalidation without restarting the app

### Connection manager

- Persistent connections stored locally — no cloud sync, no telemetry
- Test-connection feedback before saving
- Full CRUD: create, edit, delete, duplicate

### Workspace

- Multiple query tabs with dirty-state tracking and unsaved-changes prompts
- File-based tabs open `.sql` / `.cypher` / `.json` files directly from disk
- Project file browser with hidden-file toggle, query-file filter mode, and file/folder create, rename, duplicate, delete, copy path, and reveal actions
- Find + Replace — regex search and previewed replacements across the project
- Tool-window tabs can be reordered, moved between left/right panes, or popped into floating modals with drag and drop
- Snippets tool window for reusable app/project query templates organized by database kind, folder, and tags
- Diagnostics Logs tool window for inspecting redacted frontend/backend workflow logs
- Optional launch restore for the previous project and scratchpad tabs

### Appearance

Five built-in colour schemes for both the app shell and the editor:
`dbadger-dark`, `visual-studio-dark`, `visual-studio-light`, `jetbrains-darcula`, `jetbrains-light`

---

## Query command formats

SQL engines use their native SQL dialects, and Neo4j uses Cypher. MongoDB query
tabs use DBadger JSON command documents for driver-style operations from plain
JSON. See [QUERY_API.md](QUERY_API.md) for the full query API reference,
including MongoDB command documents and Stored Variable placeholders.

---

## Download

Pre-built installers are attached to each [GitHub Release](https://github.com/blackb0x3/DBadger/releases).

| Platform | Formats                                    |
|----------|--------------------------------------------|
| Linux    | `.deb` (Debian/Ubuntu), `.rpm` (Fedora/RHEL), `.AppImage` (portable) |
| Windows  | `.msi` (Windows Installer), `.exe` (NSIS)  |

> **Note:** macOS builds are not part of the DBadger alpha release scope. See
> [issue #61](https://github.com/blackb0x3/DBadger/issues/61) for the deferred
> macOS signing, notarization, and smoke-testing work.

---

## Building from source

### Prerequisites

| Tool            | Version         | Notes                                       |
|-----------------|-----------------|---------------------------------------------|
| Node.js         | 24 recommended  | Matches CI; use [nvm](https://github.com/nvm-sh/nvm) |
| Rust            | stable          | Install via [rustup](https://rustup.rs)     |
| Tauri CLI       | 2.x             | Installed automatically via `npm ci`        |

**Linux** — additional system packages required:

```sh
sudo apt-get install -y \
  libssl-dev pkg-config \
  libgtk-3-dev libwebkit2gtk-4.1-dev \
  libayatana-appindicator3-dev librsvg2-dev patchelf
```

### Steps

```sh
git clone https://github.com/blackb0x3/DBadger.git
cd DBadger

npm ci
npx tauri build
```

Compiled bundles are written to `src-tauri/target/release/bundle/`.

---

## Development

```sh
npm ci
npm run tauri dev    # start the desktop app with hot reload
```

### Useful commands

| Command                          | Description                        |
|----------------------------------|------------------------------------|
| `npm run tauri dev`              | Desktop app with hot reload        |
| `npm run dev`                    | Frontend-only Vite dev server      |
| `npm run build`                  | TypeScript + Vite production build |
| `npm run test`                   | Vitest unit tests                  |
| `npm run lint`                   | ESLint                             |
| `cd src-tauri && cargo test`     | Rust unit tests                    |
| `cd src-tauri && cargo fmt --check` | Rust formatting check           |
| `cd src-tauri && cargo clippy --all-targets -- -D warnings` | Rust linting |
| `npm run version:bump <version>` | Sync app release version records, commit, push, and tag |
| `npm run version:bump:settings <version>` | Sync app settings schema version records |

### Project layout

```
DBadger/
├── src/                   # React + TypeScript frontend
│   ├── components/        # UI components
│   ├── hooks/             # Custom React hooks
│   └── lib/               # Shared utilities, command registry, IPC wrappers
├── src-tauri/
│   ├── src/
│   │   ├── database/      # Per-engine adapters (PostgreSQL, MySQL/MariaDB, SQLite, MongoDB, Neo4j, Azure SQL)
│   │   └── lib.rs         # Tauri IPC command handlers
│   ├── Cargo.toml
│   └── tauri.conf.json
├── scripts/               # Version/schema bumping, Cargo audit, and Monaco worker checks
└── .github/workflows/
    ├── ci.yml             # Lint, build, and test on every push and pull request
    └── release.yml        # Cross-platform dry runs and GitHub Release builds
```

---

## Releasing

See [RELEASING.md](RELEASING.md) for the full release process and
[ALPHA_RELEASE_READINESS.md](ALPHA_RELEASE_READINESS.md) for the latest alpha
readiness evidence. The release workflow supports manual artifact dry runs via
GitHub Actions `workflow_dispatch`; tag pushes still publish GitHub Releases.

---

## License

DBadger is licensed under the [MIT License](LICENSE).

---

## Recommended IDE setup

[VS Code](https://code.visualstudio.com/) with the following extensions:

- [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode)
- [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
