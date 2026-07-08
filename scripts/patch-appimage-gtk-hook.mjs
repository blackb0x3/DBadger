#!/usr/bin/env node

import { createWriteStream } from "node:fs";
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const GTK_PLUGIN_URL =
  "https://raw.githubusercontent.com/tauri-apps/linuxdeploy-plugin-gtk/master/linuxdeploy-plugin-gtk.sh";
const cacheRoot = process.env.XDG_CACHE_HOME
  ? path.join(process.env.XDG_CACHE_HOME, "tauri")
  : path.join(os.homedir(), ".cache", "tauri");
const gtkPluginPath = path.join(cacheRoot, "linuxdeploy-plugin-gtk.sh");

const generatedModuleDirLine =
  'export GIO_MODULE_DIR="\\$APPDIR/${gio_extras_dir#"$APPDIR"/}"';
const generatedExtraModulesLine =
  'export GIO_EXTRA_MODULES="\\$APPDIR/${gio_extras_dir#"$APPDIR"/}"';

const finalModuleDirPattern =
  /^export GIO_MODULE_DIR="\$APPDIR\/([^"]*\/gio\/modules)"$/m;
const finalExtraModulesPattern =
  /^export GIO_EXTRA_MODULES="\$APPDIR\/([^"]*\/gio\/modules)"$/m;

function usage() {
  console.error("Usage:");
  console.error("  node scripts/patch-appimage-gtk-hook.mjs --patch-cache");
  console.error(
    "  node scripts/patch-appimage-gtk-hook.mjs --verify-appimage <path-or-glob> [...]",
  );
}

async function pathExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function downloadFile(url, destination) {
  await new Promise((resolve, reject) => {
    https
      .get(url, (response) => {
        if (
          response.statusCode >= 300 &&
          response.statusCode < 400 &&
          response.headers.location
        ) {
          response.resume();
          downloadFile(response.headers.location, destination)
            .then(resolve)
            .catch(reject);
          return;
        }

        if (response.statusCode !== 200) {
          response.resume();
          reject(new Error(`Download failed with HTTP ${response.statusCode}: ${url}`));
          return;
        }

        const file = createWriteStream(destination, { mode: 0o755 });
        file.on("finish", () => file.close(resolve));
        file.on("error", reject);
        response.pipe(file);
      })
      .on("error", reject);
  });
}

function patchGtkPluginSource(source) {
  if (source.includes(generatedModuleDirLine)) {
    return source;
  }

  if (!source.includes(generatedExtraModulesLine)) {
    throw new Error(
      "Could not find the linuxdeploy GTK GIO_EXTRA_MODULES generator line to patch.",
    );
  }

  return source.replace(
    generatedExtraModulesLine,
    `${generatedModuleDirLine}\n${generatedExtraModulesLine}`,
  );
}

async function patchCache() {
  if (!(await pathExists(gtkPluginPath))) {
    await rm(cacheRoot, { recursive: false, force: true }).catch(() => {});
    await mkdir(cacheRoot, { recursive: true });
    console.log(`Downloading linuxdeploy GTK plugin to ${gtkPluginPath}`);
    await downloadFile(GTK_PLUGIN_URL, gtkPluginPath);
  }

  const originalSource = await readFile(gtkPluginPath, "utf8");
  const patchedSource = patchGtkPluginSource(originalSource);

  if (patchedSource !== originalSource) {
    await writeFile(gtkPluginPath, patchedSource, { mode: 0o755 });
    console.log(`Patched ${gtkPluginPath}`);
  } else {
    console.log(`Already patched ${gtkPluginPath}`);
  }

  await chmod(gtkPluginPath, 0o755);
}

function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.replaceAll("*", ".*")}$`);
}

async function expandAppImageArgs(inputs) {
  const results = [];

  for (const input of inputs) {
    if (!input.includes("*")) {
      results.push(input);
      continue;
    }

    const directory = path.dirname(input);
    const basenamePattern = path.basename(input);
    const matcher = globToRegExp(basenamePattern);
    const entries = await readdir(directory).catch(() => []);
    for (const entry of entries) {
      if (matcher.test(entry)) {
        results.push(path.join(directory, entry));
      }
    }
  }

  return [...new Set(results)].sort();
}

async function extractHookFromAppImage(appImagePath) {
  const absoluteAppImagePath = path.resolve(appImagePath);
  if (!(await pathExists(absoluteAppImagePath))) {
    throw new Error(`AppImage not found: ${appImagePath}`);
  }

  await chmod(absoluteAppImagePath, 0o755);
  const tempDirectory = await mkdtemp(path.join(os.tmpdir(), "dbadger-appimage-"));

  try {
    const result = spawnSync(
      absoluteAppImagePath,
      ["--appimage-extract", "apprun-hooks/linuxdeploy-plugin-gtk.sh"],
      {
        cwd: tempDirectory,
        encoding: "utf8",
      },
    );

    if (result.status !== 0) {
      throw new Error(
        [
          `Failed to extract AppImage hook from ${appImagePath}.`,
          result.stdout.trim(),
          result.stderr.trim(),
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }

    const hookPath = path.join(
      tempDirectory,
      "squashfs-root",
      "apprun-hooks",
      "linuxdeploy-plugin-gtk.sh",
    );
    return await readFile(hookPath, "utf8");
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
}

function verifyHookSource(hookSource, appImagePath) {
  const moduleDirMatch = hookSource.match(finalModuleDirPattern);
  if (!moduleDirMatch) {
    throw new Error(`Packed AppImage hook is missing GIO_MODULE_DIR: ${appImagePath}`);
  }

  const extraModulesMatch = hookSource.match(finalExtraModulesPattern);
  if (!extraModulesMatch) {
    throw new Error(`Packed AppImage hook is missing GIO_EXTRA_MODULES: ${appImagePath}`);
  }

  if (moduleDirMatch[1] !== extraModulesMatch[1]) {
    throw new Error(
      `Packed AppImage hook has mismatched GIO module paths: ${appImagePath}`,
    );
  }

  if (moduleDirMatch[1].includes("..")) {
    throw new Error(
      `Packed AppImage hook GIO_MODULE_DIR must stay under APPDIR: ${appImagePath}`,
    );
  }
}

async function verifyAppImages(inputs) {
  const appImagePaths = await expandAppImageArgs(inputs);
  if (appImagePaths.length === 0) {
    throw new Error("No AppImage files matched the verification input.");
  }

  for (const appImagePath of appImagePaths) {
    const hookSource = await extractHookFromAppImage(appImagePath);
    verifyHookSource(hookSource, appImagePath);
    console.log(`Verified packed AppImage GTK hook: ${appImagePath}`);
  }
}

async function main() {
  const [mode, ...args] = process.argv.slice(2);

  if (mode === "--patch-cache" && args.length === 0) {
    await patchCache();
    return;
  }

  if (mode === "--verify-appimage") {
    await verifyAppImages(args);
    return;
  }

  usage();
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
