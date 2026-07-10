#!/usr/bin/env node
/**
 * Synchronise DBadger release versions and, when explicitly requested, the app
 * settings schema version.
 *
 * Usage:
 *   node scripts/bump-version.mjs <app-version>
 *   npm run version:bump <app-version>
 *   node scripts/bump-version.mjs --settings-schema <schema-version>
 *   npm run version:bump:settings <schema-version>
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(__dirname, '..');

// Official semver regex from https://semver.org/#is-there-a-suggested-regular-expression-regex-to-check-a-semver-string
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const args = parseArgs(process.argv.slice(2));
validateSemver(args.version);

if (args.mode === 'settings') {
  bumpSettingsSchemaVersion(args.root, args.version, args.dryRun);
} else {
  bumpAppVersion(args.root, args.version, args.dryRun);
}

function parseArgs(argv) {
  let mode = 'app';
  let root = DEFAULT_ROOT;
  let dryRun = false;
  const positional = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--settings-schema') {
      mode = 'settings';
      continue;
    }

    if (arg === '--root') {
      const value = argv[index + 1];
      if (!value) {
        fail('Error: --root requires a path.');
      }
      root = resolve(value);
      index += 1;
      continue;
    }

    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }

    if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    }

    if (arg.startsWith('--')) {
      fail(`Error: Unknown option "${arg}".`);
    }

    positional.push(arg);
  }

  if (positional.length !== 1) {
    printUsage();
    process.exit(1);
  }

  return {
    mode,
    root,
    dryRun,
    version: positional[0],
  };
}

function printUsage() {
  console.error('Usage:');
  console.error('  node scripts/bump-version.mjs <app-version>');
  console.error('  node scripts/bump-version.mjs --settings-schema <schema-version>');
  console.error('');
  console.error('Examples:');
  console.error('  npm run version:bump 0.2.0');
  console.error('  npm run version:bump:settings 1.1.0');
}

function validateSemver(version) {
  if (!SEMVER_RE.test(version)) {
    fail(`Error: "${version}" is not a valid semver string.
Expected format: MAJOR.MINOR.PATCH[-prerelease][+build]
See https://semver.org for the full specification.`);
  }
}

function bumpAppVersion(root, newVersion, dryRun) {
  const tagName = `v${newVersion}`;
  ensureGitAvailable(root);
  ensureTagDoesNotExist(root, tagName);

  const changes = [];

  const pkgPath = resolve(root, 'package.json');
  const pkg = readJson(pkgPath);
  const oldPkgVersion = pkg.version;
  pkg.version = newVersion;
  changes.push({
    path: pkgPath,
    label: 'package.json',
    oldVersion: oldPkgVersion,
    content: `${JSON.stringify(pkg, null, 2)}\n`,
  });

  const packageLockPath = resolve(root, 'package-lock.json');
  const packageLock = readJson(packageLockPath);
  const oldPackageLockVersion = packageLock.version;
  packageLock.version = newVersion;
  if (packageLock.packages?.['']) {
    packageLock.packages[''].version = newVersion;
  }
  changes.push({
    path: packageLockPath,
    label: 'package-lock.json',
    oldVersion: oldPackageLockVersion,
    content: `${JSON.stringify(packageLock, null, 2)}\n`,
  });

  const cargoPath = resolve(root, 'src-tauri', 'Cargo.toml');
  const cargoContent = readText(cargoPath);
  const cargoVersionMatch = cargoContent.match(/^version = "([^"]+)"/m);
  if (!cargoVersionMatch) {
    fail('Error: Could not find a version = "..." entry in src-tauri/Cargo.toml');
  }
  changes.push({
    path: cargoPath,
    label: 'src-tauri/Cargo.toml',
    oldVersion: cargoVersionMatch[1],
    content: cargoContent.replace(/^version = "[^"]+"/m, `version = "${newVersion}"`),
  });

  const tauriConfPath = resolve(root, 'src-tauri', 'tauri.conf.json');
  const tauriConf = readJson(tauriConfPath);
  const oldTauriVersion = tauriConf.version;
  tauriConf.version = newVersion;
  changes.push({
    path: tauriConfPath,
    label: 'src-tauri/tauri.conf.json',
    oldVersion: oldTauriVersion,
    content: `${JSON.stringify(tauriConf, null, 2)}\n`,
  });

  const cargoLockPath = resolve(root, 'src-tauri', 'Cargo.lock');
  const cargoLockContent = readText(cargoLockPath);
  const cargoLockMatch = cargoLockContent.match(
    /(\[\[package\]\]\nname = "dbadger"\nversion = ")([^"]+)(")/,
  );
  if (cargoLockMatch) {
    changes.push({
      path: cargoLockPath,
      label: 'src-tauri/Cargo.lock',
      oldVersion: cargoLockMatch[2],
      content: cargoLockContent.replace(
        /(\[\[package\]\]\nname = "dbadger"\nversion = ")[^"]+(")/,
        `$1${newVersion}$2`,
      ),
    });
  }

  const readmePath = resolve(root, 'README.md');
  const readmeContent = readText(readmePath);
  const readmeVersionMatch = readmeContent.match(
    /(img\.shields\.io\/badge\/version-)(\d+\.\d+\.\d+)((?:--alpha)?-blue)/,
  );
  if (readmeVersionMatch) {
    changes.push({
      path: readmePath,
      label: 'README.md',
      oldVersion: readmeVersionMatch[2],
      content: readmeContent.replace(
        /(img\.shields\.io\/badge\/version-)\d+\.\d+\.\d+((?:--alpha)?-blue)/,
        `$1${newVersion}$2`,
      ),
    });
  }

  writeChanges(changes, newVersion, dryRun, 'App version');
  if (dryRun) {
    printReleaseNextSteps(newVersion);
    return;
  }

  commitPushAndTagRelease(root, newVersion, tagName, changes);
}

function bumpSettingsSchemaVersion(root, newVersion, dryRun) {
  const changes = [];

  const settingsPath = resolve(root, 'src', 'lib', 'settings.ts');
  const settingsContent = readText(settingsPath);
  const settingsMatch = settingsContent.match(
    /const CURRENT_SETTINGS_VERSION: AppSettingsSchemaVersion = "([^"]+)";/,
  );
  if (!settingsMatch) {
    fail('Error: Could not find CURRENT_SETTINGS_VERSION in src/lib/settings.ts');
  }
  changes.push({
    path: settingsPath,
    label: 'src/lib/settings.ts',
    oldVersion: settingsMatch[1],
    content: settingsContent.replace(
      /const CURRENT_SETTINGS_VERSION: AppSettingsSchemaVersion = "[^"]+";/,
      `const CURRENT_SETTINGS_VERSION: AppSettingsSchemaVersion = "${newVersion}";`,
    ),
  });

  const typesPath = resolve(root, 'src', 'types.ts');
  const typesContent = readText(typesPath);
  const typesMatch = typesContent.match(
    /export type AppSettingsSchemaVersion = "([^"]+)";/,
  );
  if (!typesMatch) {
    fail('Error: Could not find AppSettingsSchemaVersion in src/types.ts');
  }
  changes.push({
    path: typesPath,
    label: 'src/types.ts',
    oldVersion: typesMatch[1],
    content: typesContent.replace(
      /export type AppSettingsSchemaVersion = "[^"]+";/,
      `export type AppSettingsSchemaVersion = "${newVersion}";`,
    ),
  });

  writeChanges(changes, newVersion, dryRun, 'Settings schema version');
  console.log('');
  console.log('Next steps:');
  console.log('  Add or update settings migration tests.');
  console.log(`  git commit -am "chore: bump settings schema to ${newVersion}"`);
}

function writeChanges(changes, newVersion, dryRun, summaryLabel) {
  for (const change of changes) {
    if (typeof change.oldVersion !== 'string') {
      fail(`Error: ${change.label} does not contain a string version.`);
    }
  }

  if (!dryRun) {
    for (const change of changes) {
      writeText(change.path, change.content);
    }
  }

  for (const change of changes) {
    console.log(
      `${change.label.padEnd(28)} ${change.oldVersion} -> ${newVersion}${
        dryRun ? ' (dry run)' : ''
      }`,
    );
  }

  console.log('');
  console.log(`${summaryLabel} ${dryRun ? 'would be bumped' : 'bumped'} to ${newVersion}.`);
}

function printReleaseNextSteps(newVersion) {
  console.log('');
  console.log('Release steps:');
  console.log(`  git add ${releaseFileList().join(' ')}`);
  console.log(`  git commit -m "chore: release v${newVersion}"`);
  console.log(`  git push origin HEAD:main`);
  console.log(`  git tag v${newVersion}`);
  console.log(`  git push origin v${newVersion}`);
}

function readJson(filePath) {
  return JSON.parse(readText(filePath));
}

function readText(filePath) {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (err) {
    fail(`Error reading ${filePath}: ${err.message}`);
  }
}

function writeText(filePath, content) {
  try {
    writeFileSync(filePath, content);
  } catch (err) {
    fail(`Error writing ${filePath}: ${err.message}`);
  }
}

function ensureGitAvailable(root) {
  try {
    runGit(root, ['rev-parse', '--is-inside-work-tree']);
  } catch {
    fail('Error: app-version release mode must run inside a Git worktree.');
  }
}

function ensureTagDoesNotExist(root, tagName) {
  const existingTag = runGit(root, ['tag', '--list', tagName]).trim();
  if (existingTag) {
    fail(`Error: Git tag ${tagName} already exists.`);
  }

  const remoteTag = runGit(root, [
    'ls-remote',
    '--tags',
    'origin',
    `refs/tags/${tagName}`,
  ]).trim();
  if (remoteTag) {
    fail(`Error: Git tag ${tagName} already exists on origin.`);
  }
}

function commitPushAndTagRelease(root, newVersion, tagName, changes) {
  const files = changes.map((change) => relativeToRoot(root, change.path));
  runGit(root, ['add', ...files]);

  const stagedChanges = runGit(root, ['diff', '--cached', '--name-only']).trim();
  if (stagedChanges) {
    runGit(root, ['commit', '-m', `chore: release ${tagName}`], {
      stdio: 'inherit',
    });
  } else {
    console.log('');
    console.log('No version file changes to commit.');
  }

  runGit(root, ['push', 'origin', 'HEAD:main'], { stdio: 'inherit' });
  runGit(root, ['tag', tagName]);
  runGit(root, ['push', 'origin', tagName], { stdio: 'inherit' });

  console.log('');
  console.log(`Release ${tagName} pushed.`);
}

function runGit(root, args, options = {}) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: options.stdio ?? ['ignore', 'pipe', 'pipe'],
  });
}

function relativeToRoot(root, filePath) {
  return filePath.startsWith(`${root}/`)
    ? filePath.slice(root.length + 1)
    : filePath;
}

function releaseFileList() {
  return [
    'package.json',
    'package-lock.json',
    'src-tauri/Cargo.toml',
    'src-tauri/tauri.conf.json',
    'src-tauri/Cargo.lock',
    'README.md',
  ];
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
