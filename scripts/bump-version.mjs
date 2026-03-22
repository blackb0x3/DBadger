#!/usr/bin/env node
/**
 * bump-version.mjs
 *
 * Synchronises the version string across the three files that must always
 * stay in sync:
 *   - package.json
 *   - src-tauri/Cargo.toml
 *   - src-tauri/tauri.conf.json
 *
 * Usage:
 *   node scripts/bump-version.mjs <new-version>
 *   npm run version:bump <new-version>
 *
 * Example:
 *   npm run version:bump 0.2.0
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// ── Validate input ────────────────────────────────────────────────────────────

const newVersion = process.argv[2];

if (!newVersion) {
  console.error('Error: No version argument supplied.');
  console.error('');
  console.error('Usage:   node scripts/bump-version.mjs <version>');
  console.error('Example: node scripts/bump-version.mjs 0.2.0');
  process.exit(1);
}

// Official semver regex from https://semver.org/#is-there-a-suggested-regular-expression-regex-to-check-a-semver-string
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

if (!SEMVER_RE.test(newVersion)) {
  console.error(`Error: "${newVersion}" is not a valid semver string.`);
  console.error('Expected format: MAJOR.MINOR.PATCH[-prerelease][+build]');
  console.error('See https://semver.org for the full specification.');
  process.exit(1);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function readJSON(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(`Error reading ${filePath}: ${err.message}`);
    process.exit(1);
  }
}

function writeJSON(filePath, data) {
  try {
    writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n');
  } catch (err) {
    console.error(`Error writing ${filePath}: ${err.message}`);
    process.exit(1);
  }
}

function readText(filePath) {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (err) {
    console.error(`Error reading ${filePath}: ${err.message}`);
    process.exit(1);
  }
}

function writeText(filePath, content) {
  try {
    writeFileSync(filePath, content);
  } catch (err) {
    console.error(`Error writing ${filePath}: ${err.message}`);
    process.exit(1);
  }
}

// ── 1. package.json ───────────────────────────────────────────────────────────

const pkgPath = resolve(ROOT, 'package.json');
const pkg = readJSON(pkgPath);
const oldPkgVersion = pkg.version;
pkg.version = newVersion;
writeJSON(pkgPath, pkg);
console.log(`package.json              ${oldPkgVersion} → ${newVersion}`);

// ── 2. src-tauri/Cargo.toml ───────────────────────────────────────────────────

const cargoPath = resolve(ROOT, 'src-tauri', 'Cargo.toml');
const cargoContent = readText(cargoPath);

// Match the first standalone `version = "..."` line (the [package] entry).
// Dependency version references use inline table syntax and do not start at
// column 0 with just `version =`, so this pattern is unambiguous.
const cargoVersionMatch = cargoContent.match(/^version = "([^"]+)"/m);
if (!cargoVersionMatch) {
  console.error('Error: Could not find a version = "..." entry in src-tauri/Cargo.toml');
  process.exit(1);
}
const oldCargoVersion = cargoVersionMatch[1];
const newCargoContent = cargoContent.replace(
  /^version = "[^"]+"/m,
  `version = "${newVersion}"`,
);
writeText(cargoPath, newCargoContent);
console.log(`src-tauri/Cargo.toml      ${oldCargoVersion} → ${newVersion}`);

// ── 3. src-tauri/tauri.conf.json ─────────────────────────────────────────────

const tauriConfPath = resolve(ROOT, 'src-tauri', 'tauri.conf.json');
const tauriConf = readJSON(tauriConfPath);
const oldTauriVersion = tauriConf.version;
tauriConf.version = newVersion;
writeJSON(tauriConfPath, tauriConf);
console.log(`src-tauri/tauri.conf.json ${oldTauriVersion} → ${newVersion}`);

// ── Summary ───────────────────────────────────────────────────────────────────

console.log('');
console.log(`Version bumped to ${newVersion}.`);
console.log('');
console.log('Next steps:');
console.log(`  git commit -am "chore: release v${newVersion}"`);
console.log(`  git tag v${newVersion}`);
console.log(`  git push origin main --tags`);
