# Releasing DBadger

DBadger releases follow Semantic Versioning (semver): MAJOR.MINOR.PATCH.
Increment PATCH for bug fixes, MINOR for new features, MAJOR for breaking changes.
See https://semver.org for the full specification.

## Release steps

1. **Ensure main is clean and CI is green**

   All commits on `main` should have passed the CI workflow before tagging.
   Before a public release, also run the local supply-chain gates:

   ```sh
   npm ci --ignore-scripts
   npm audit signatures
   npm audit --audit-level=high
   cargo install cargo-audit --locked
   node scripts/run-cargo-audit.mjs
   cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
   cargo test --locked --manifest-path src-tauri/Cargo.toml
   ```

2. **Bump the version**

   ```sh
   npm run version:bump <new-version>
   # e.g. npm run version:bump 0.2.0
   ```

   This updates the app version records that must stay in sync:
   `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`,
   `src-tauri/tauri.conf.json`, the DBadger package entry in
   `src-tauri/Cargo.lock` when present, and the README version badge.

   App settings schema versions are intentionally separate. Only bump them when
   persisted settings shape changes:

   ```sh
   npm run version:bump:settings <new-settings-schema-version>
   # e.g. npm run version:bump:settings 1.1.0
   ```

3. **Commit the version bump**

   ```sh
   git commit -am "chore: release v<new-version>"
   # e.g. git commit -am "chore: release v0.2.0"
   ```

4. **Tag the release**

   ```sh
   git tag v<new-version>
   # e.g. git tag v0.2.0
   ```

5. **Push to GitHub**

   ```sh
   git push origin main --tags
   ```

   Pushing the tag triggers the `release` workflow in GitHub Actions. The same
   workflow can also be run manually with `workflow_dispatch` for a Linux and
   Windows artifact dry run; manual runs build and upload artifacts but do not
   create a GitHub Release.

6. **Monitor the release workflow**

   Open the repository on GitHub and navigate to **Actions → Release** to
   watch the workflow progress. The workflow:
   - Validates that all three version files match the pushed tag.
   - Installs npm dependencies with lifecycle scripts disabled.
   - Verifies npm registry signatures and high-severity advisories.
   - Audits Rust dependencies through RustSec advisories.
   - Builds the app in parallel on Linux and Windows.
   - Creates a GitHub Release with auto-generated release notes and attaches
     Linux and Windows artifacts.

7. **Verify the GitHub Release**

   Once the workflow completes, open **Releases** on GitHub and confirm:
   - The release is listed as a pre-release named `DBadger v<new-version> (Alpha)`.
   - All expected artifacts are attached:
     - Linux: `.deb`, `.rpm`, `.AppImage`
     - Windows: `.msi`, `.exe` (NSIS installer)

## Platform scope

Alpha releases currently target Linux and Windows only. macOS release support is
deferred until DBadger has Apple Developer signing/notarization credentials and
a documented macOS smoke-test path. Track that work in
<https://github.com/blackb0x3/DBadger/issues/61>.

## Code signing

Linux artifacts are currently distributed as local `.deb`, `.rpm`, and
`.AppImage` files. Windows installers may be unsigned for public alpha releases,
but signing is required before a stable or broadly distributed full release.
Unsigned Windows alpha installers can trigger operating-system trust prompts.

To enable the current Windows signing path, add the following secrets to the repository
(**Settings → Secrets and variables → Actions**):

| Secret | Platform | Description |
|--------|----------|-------------|
| `WINDOWS_CERTIFICATE` | Windows | Base64-encoded `.pfx` certificate |
| `WINDOWS_CERTIFICATE_PASSWORD` | Windows | Password for the `.pfx` file |

When these secrets are present the release workflow imports the certificate
after npm dependency installation, npm security checks, and the frontend build.
The Tauri packaging command disables the duplicate frontend prebuild command so
npm lifecycle scripts are not reintroduced after the certificate is available.
The certificate is still present while Rust/Tauri packaging runs; if using a
cloud/HSM-backed signing provider instead of an exportable `.pfx`, update the
workflow to sign after artifact generation or through the provider's signing
tool before releasing.
