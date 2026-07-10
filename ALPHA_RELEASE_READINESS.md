# DBadger Alpha Release Readiness

Date: 2026-07-10

This report covers alpha-readiness evidence for `main` through commit
`1547216af0187b25b7c8e8e2b2b7d24da9eb39f9` (`1547216`). App version records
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

A fresh manual release workflow dry run passed for the planned alpha commit:

<https://github.com/blackb0x3/DBadger/actions/runs/29112329729>

- Trigger: `workflow_dispatch`
- Commit: `1547216af0187b25b7c8e8e2b2b7d24da9eb39f9`
- Created: 2026-07-10T17:49:15Z
- Artifact label: `alpha-0.1.0-1547216`
- GitHub Release publication: skipped as intended for manual dispatch
- Version/tag publication: no version bump and no tag created
- Result: passed

The uploaded dry-run artifact set was verified complete:

- `dbadger-linux-appimage-ubuntu22-alpha-0.1.0-1547216`
  - `dbadger_0.1.0_amd64_ubuntu22.AppImage`
- `dbadger-linux-appimage-ubuntu26-alpha-0.1.0-1547216`
  - `dbadger_0.1.0_amd64_ubuntu26.AppImage`
- `dbadger-linux-packages-ubuntu22-alpha-0.1.0-1547216`
  - `dbadger_0.1.0_amd64.deb`
  - `dbadger-0.1.0-1.x86_64.rpm`
- `dbadger-windows-alpha-0.1.0-1547216`
  - `dbadger_0.1.0_x64_en-US.msi`
  - `dbadger_0.1.0_x64-setup.exe`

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
release candidates from dry run `29112329729` work as intended on their
respective operating systems.

Install/run smoke:

- App launches from each installer/package.
- No missing WebKit, GTK, or AppImage runtime errors were observed on Linux.
- Windows SmartScreen/unsigned prompts appeared as expected and install
  continued successfully.

Feature sanity on installed builds:

- connection CRUD against live databases
- schema loading against SQL Server after resolving an environment firewall issue
- query execution and cancellation, including a deliberately delayed query
- JSON and CSV result export
- settings persistence after restart
- tool-window layout persistence after restart, including docked panes and
  floating modals

Release posture checks:

- No unexpected extra artifacts were present.
- No macOS artifact was present.
- Windows artifacts are unsigned; this is accepted for alpha.
- The dry run did not create a GitHub Release or tag.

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

1. Tag `v0.1.0`.
2. Confirm the tag-triggered release workflow publishes a pre-release named
   `DBadger v0.1.0 (Alpha)`.
3. Verify the GitHub Release includes Linux `.deb`, `.rpm`, `.AppImage` and
   Windows `.msi`, NSIS `.exe` artifacts.
