# DBadger Alpha Release Readiness

Date: 2026-07-10

This report covers alpha-readiness evidence for `main` through commit
`727c1123761bc3bcf65a837ce274de02ca12e63b` (`727c112`). App version records
remain aligned at `0.1.0` in `package.json`, `package-lock.json`,
`src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, and DBadger's
`src-tauri/Cargo.lock` package entry; the README badge advertises
`0.1.0-alpha`.

## Automated gates

- Working tree before the readiness refresh: clean
- Maintainer-verified local gate on the planned alpha commit: passed
  - `npm run lint`
  - `npm run build`
  - `npm run test`
  - `cargo fmt --check --manifest-path src-tauri/Cargo.toml`
  - `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`
  - `cargo test --manifest-path src-tauri/Cargo.toml`
- Supply-chain gates for the planned alpha commit: passed
  - `npm ci --ignore-scripts`
  - `npm audit signatures`
  - `npm audit --audit-level=high`
  - `node scripts/run-cargo-audit.mjs`
  - locked Rust Clippy/test checks from the release procedure
- Monaco worker verification passed as part of `npm run build`.

## Release dry run

Manual release workflow run
<https://github.com/blackb0x3/DBadger/actions/runs/29111045069> was dispatched
for commit `727c1123761bc3bcf65a837ce274de02ca12e63b` and then cancelled before
completion so this documentation/tooling refresh could be included.

Before tagging `v0.1.0`, dispatch and confirm a fresh manual `workflow_dispatch`
release dry run for the commit that includes this readiness refresh. Confirm the
run completes successfully and that the expected Linux and Windows artifacts are
present.

## Platform scope

DBadger alpha releases are scoped to Linux and Windows only. macOS release
support is a known limitation and is tracked in
<https://github.com/blackb0x3/DBadger/issues/61>. macOS is deferred until Apple
Developer signing/notarization credentials and a macOS smoke-test path are
available.

## Dependency and advisory status

- High-severity production vulnerabilities: none known from the verified
  `npm audit --audit-level=high` gate
- npm registry signature verification: passed in the verified supply-chain gate
- RustSec audit wrapper: passed in the verified supply-chain gate
- Accepted residual Rust advisory groups remain documented in `SECURITY.md` and
  `src-tauri/audit.toml`.
- Existing build note: Vite reports large Monaco-related chunks during
  production builds; this is a bundle-size warning, not a failed gate.

## Smoke status

Maintainer smoke testing confirmed the Linux distribution candidates and Windows
release candidates work as intended on their respective operating systems.
Covered areas include:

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
- large-result responsiveness in installed apps

Automated adapter and regression coverage passed for the engines represented in
the test suites, including Azure SQL row-limit reporting, SQL parsing, SQLite URL
construction, MongoDB parameter handling and schema inference, Neo4j graph
accumulation, IPC validation, settings migration, floating tool-window layout,
autocomplete fixtures, result rendering, exports, diagnostics logs, snippets,
stored variables, and large-result table pagination behavior.

## Signing status

- Linux artifacts: unsigned
- Windows artifacts: unsigned for alpha unless signing secrets are configured in
  GitHub Actions
- Unsigned Windows artifacts are accepted for public alpha, with the expectation
  that Windows signing is in place before a stable or broadly distributed full
  release.

## Release boundary

Alpha readiness checks stop before tagging or publication. Before publishing:

1. Confirm the manual release dry run for the latest pushed `main` commit passed.
2. Tag `v0.1.0`.
3. Confirm the tag-triggered release workflow publishes a pre-release named
   `DBadger v0.1.0 (Alpha)`.
4. Verify the GitHub Release includes Linux `.deb`, `.rpm`, `.AppImage` and
   Windows `.msi`, NSIS `.exe` artifacts.
