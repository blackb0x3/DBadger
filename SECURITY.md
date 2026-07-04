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
MongoDB connection strings, full Neo4j URIs, raw query text, file contents,
replacement text, or other credential/content payloads. Prefer safe connection
metadata such as connection id/name/kind, endpoint, database, auth mode, row
limit, query length, result-set count, row counts, elapsed time, selected format,
command id, and tool-window id/side/modal id/width/position/size.

## Dependency advisories

`monaco-editor` currently pins `dompurify` to an exact version, so DBadger uses
an npm override to keep Monaco on the current supported release while applying
the patched DOMPurify release. Any Monaco upgrade should re-check whether the
override is still needed and must pass the bundled worker/CSP verification in
`scripts/verify-monaco-workers.mjs`.
