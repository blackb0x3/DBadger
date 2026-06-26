# Security notes

## Content Security Policy

`script-src` intentionally excludes `unsafe-eval`. Monaco is bundled by Vite and
starts its language workers through blob bootstrap URLs; the production build
verifies the worker assets and bootstrap code in
`scripts/verify-monaco-workers.mjs`.

`style-src` still includes `unsafe-inline`. This is currently required by:

- Monaco Editor, which injects runtime styles and applies inline geometry.
- DBadger's virtualized results table, split panes, tool-window sizing, and tree
  indentation, which use React style attributes for measured values.

Removing `unsafe-inline` requires replacing those runtime style attributes or
adopting a CSP-compatible styling strategy. It must not be removed without
testing editor layout, result virtualization, split-pane resizing, tool-window
resizing, and project/schema tree indentation in packaged builds.

## Dependency advisories

`monaco-editor` currently pins `dompurify` to an exact version, so DBadger uses
an npm override to keep Monaco on the current supported release while applying
the patched DOMPurify release. Any Monaco upgrade should re-check whether the
override is still needed and must pass the bundled worker/CSP verification in
`scripts/verify-monaco-workers.mjs`.
