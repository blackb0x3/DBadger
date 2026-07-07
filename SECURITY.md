# Security notes

## Content Security Policy

`script-src` intentionally excludes `unsafe-eval`. Monaco is bundled by Vite and
starts its language workers through blob bootstrap URLs; the production build
verifies the worker assets and bootstrap code in
`scripts/verify-monaco-workers.mjs`.

`style-src` still includes `unsafe-inline`. This is currently required by:

- Monaco Editor, which injects runtime styles and applies inline geometry.
- DBadger's virtualized results table, split panes, tool-window sizing and
  floating positioning, and tree indentation, which use React style attributes
  for measured values.

Removing `unsafe-inline` requires replacing those runtime style attributes or
adopting a CSP-compatible styling strategy. It must not be removed without
testing editor layout, result virtualization, split-pane resizing, tool-window
resizing/floating positioning, and project/schema tree indentation in packaged
builds.

## Logging and data redaction

Frontend workflow logs go through `src/lib/logger.ts`, which redacts sensitive
payload fields before writing to the developer console. Backend logs use the
Rust `log` facade through `tauri-plugin-log` and are written to stdout and the
app log directory.

Logs must not include passwords, client secrets, tokens, private keys, full
MySQL/MariaDB connection URLs, full MongoDB connection strings, full Neo4j URIs,
raw query text, file contents, replacement text, or other credential/content
payloads. Prefer safe connection metadata such as connection id/name/kind,
endpoint, database, auth mode, row limit, query length, result-set count, row
counts, elapsed time, selected format, command id, and tool-window
id/side/modal id/width/position/size.

## Dependency advisories

`monaco-editor` currently pins `dompurify` to an exact version, so DBadger uses
an npm override to keep Monaco on the current supported release while applying
the patched DOMPurify release. Any Monaco upgrade should re-check whether the
override is still needed and must pass the bundled worker/CSP verification in
`scripts/verify-monaco-workers.mjs`.

CI and release installs use `npm ci --ignore-scripts` so dependency lifecycle
scripts cannot execute during the trusted build path. This is intentional:
packages that require install-time scripts must be reviewed before they are
added, and the workflow should stay script-disabled unless there is a documented
exception.

Frontend dependency gates include `npm audit signatures` and
`npm audit --audit-level=high`. CI and release builds do not cache
`node_modules`; they reinstall from `package-lock.json` and verify registry
signatures and high-severity advisories before building artifacts.

Rust dependency gates use locked Cargo resolution for CI checks and release
packaging, plus `node scripts/run-cargo-audit.mjs` for RustSec advisories. That
wrapper runs `cargo audit --deny warnings` and expands the accepted advisory
IDs from `src-tauri/audit.toml`. New vulnerabilities, warnings, or yanked crates
should fail the gate unless the exception is reviewed and documented there.

Current accepted Rust advisory groups:

- `tiberius` pins an older Rustls stack, leaving `rustls-webpki` advisories
  accepted until the SQL Server driver can upgrade its TLS dependencies or be
  replaced.
- Linux Tauri/WebKit dependencies use GTK3 crates with unmaintained/unsoundness
  advisories accepted until the upstream runtime moves away from that stack.
- A small set of transitive maintenance warnings and an inactive `rsa` lockfile
  advisory are accepted in `src-tauri/audit.toml`; remove each ignore as soon as
  an upstream upgrade makes it unnecessary.

Windows signing material should be exposed as late as the current packaging
flow allows. The release workflow builds the frontend before importing the
optional certificate and disables Tauri's duplicate frontend prebuild command
during packaging. The certificate is still available while the Rust/Tauri
bundle step runs; moving to a post-build or HSM-backed signing provider should
remove that remaining exposure before a broadly distributed stable release.
