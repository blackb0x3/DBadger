# Releasing DBadger

DBadger releases follow Semantic Versioning (semver): MAJOR.MINOR.PATCH.
Increment PATCH for bug fixes, MINOR for new features, MAJOR for breaking changes.
See https://semver.org for the full specification.

## Release steps

1. **Ensure main is clean and CI is green**

   All commits on `main` should have passed the CI workflow before tagging.

2. **Bump the version**

   ```sh
   npm run version:bump <new-version>
   # e.g. npm run version:bump 0.2.0
   ```

   This updates the version in all three files that must stay in sync:
   `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.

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
   workflow can also be run manually with `workflow_dispatch` for a
   cross-platform artifact dry run; manual runs build and upload artifacts but
   do not create a GitHub Release.

6. **Monitor the release workflow**

   Open the repository on GitHub and navigate to **Actions → Release** to
   watch the workflow progress. The workflow:
   - Validates that all three version files match the pushed tag.
   - Builds the app in parallel on Linux, macOS, and Windows.
   - Creates a GitHub Release with auto-generated release notes and attaches
     all platform artifacts.

7. **Verify the GitHub Release**

   Once the workflow completes, open **Releases** on GitHub and confirm:
   - The release is listed as a pre-release named `DBadger v<new-version> (Alpha)`.
   - All expected artifacts are attached:
     - Linux: `.deb`, `.rpm`, `.AppImage`
     - macOS: `.dmg`
     - Windows: `.msi`, `.exe` (NSIS installer)

## Optional: code signing

Builds are unsigned by default (suitable for alpha releases). To enable
signing, add the following secrets to the repository
(**Settings → Secrets and variables → Actions**):

| Secret | Platform | Description |
|--------|----------|-------------|
| `APPLE_CERTIFICATE` | macOS | Base64-encoded `.p12` certificate |
| `APPLE_CERTIFICATE_PASSWORD` | macOS | Password for the `.p12` file |
| `WINDOWS_CERTIFICATE` | Windows | Base64-encoded `.pfx` certificate |
| `WINDOWS_CERTIFICATE_PASSWORD` | Windows | Password for the `.pfx` file |

When these secrets are present the release workflow imports them automatically
during the build step.
