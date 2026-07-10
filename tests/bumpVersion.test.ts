import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = join(process.cwd(), "scripts", "bump-version.mjs");

let tempRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempRoots.map((root) => rm(root, { recursive: true, force: true })),
  );
  tempRoots = [];
});

describe("bump-version script", () => {
  it("updates only DBadger app version records in app-version mode", async () => {
    const root = await createFixtureRoot();
    await initFixtureGit(root);

    await execScript(root, ["0.2.0"]);

    expect(JSON.parse(await readFixture(root, "package.json")).version).toBe("0.2.0");
    expect(JSON.parse(await readFixture(root, "package-lock.json")).version)
      .toBe("0.2.0");
    expect(JSON.parse(await readFixture(root, "package-lock.json")).packages[""].version)
      .toBe("0.2.0");
    expect(
      JSON.parse(await readFixture(root, "package-lock.json")).packages[
        "node_modules/example"
      ].version,
    ).toBe("0.1.0");
    expect(await readFixture(root, "src-tauri/Cargo.toml")).toContain(
      'version = "0.2.0"',
    );
    expect(JSON.parse(await readFixture(root, "src-tauri/tauri.conf.json")).version)
      .toBe("0.2.0");
    expect(await readFixture(root, "src-tauri/Cargo.lock")).toContain(
      'name = "dbadger"\nversion = "0.2.0"',
    );
    expect(await readFixture(root, "src-tauri/Cargo.lock")).toContain(
      'name = "byteorder-lite"\nversion = "0.1.0"',
    );
    expect(await readFixture(root, "src/lib/settings.ts")).toContain(
      'CURRENT_SETTINGS_VERSION: AppSettingsSchemaVersion = "1.0.0"',
    );
    expect(await readFixture(root, "README.md")).toContain(
      "version-0.2.0--alpha-blue",
    );
    expect(await git(root, ["tag", "--list", "v0.2.0"])).toBe("v0.2.0");
    expect(await git(root, ["rev-parse", "--verify", "origin/main"])).not.toBe("");
  });

  it("updates only settings schema records in settings-schema mode", async () => {
    const root = await createFixtureRoot();

    await execScript(root, ["--settings-schema", "1.1.0"]);

    expect(JSON.parse(await readFixture(root, "package.json")).version).toBe("0.1.0");
    expect(JSON.parse(await readFixture(root, "package-lock.json")).version)
      .toBe("0.1.0");
    expect(await readFixture(root, "src/lib/settings.ts")).toContain(
      'CURRENT_SETTINGS_VERSION: AppSettingsSchemaVersion = "1.1.0"',
    );
    expect(await readFixture(root, "src/types.ts")).toContain(
      'export type AppSettingsSchemaVersion = "1.1.0";',
    );
  });

  it("rejects invalid semver before writing files", async () => {
    const root = await createFixtureRoot();
    const before = await readFixture(root, "package.json");

    await expect(execScript(root, ["not-a-version"])).rejects.toMatchObject({
      code: 1,
    });

    expect(await readFixture(root, "package.json")).toBe(before);
  });
});

async function execScript(root: string, args: string[]) {
  return execFileAsync("node", [SCRIPT_PATH, "--root", root, ...args], {
    cwd: process.cwd(),
  });
}

async function git(root: string, args: string[]) {
  const { stdout } = await execFileAsync("git", args, {
    cwd: root,
  });
  return stdout.trim();
}

async function initFixtureGit(root: string) {
  const remote = await mkdtemp(join(tmpdir(), "dbadger-version-remote-"));
  tempRoots.push(remote);

  await execFileAsync("git", ["init", "--bare", remote]);
  await execFileAsync("git", ["init", "-b", "main"], { cwd: root });
  await execFileAsync("git", ["config", "user.email", "dbadger@example.test"], {
    cwd: root,
  });
  await execFileAsync("git", ["config", "user.name", "DBadger Test"], {
    cwd: root,
  });
  await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: root });
  await execFileAsync("git", ["add", "."], { cwd: root });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: root });
  await execFileAsync("git", ["push", "origin", "main"], { cwd: root });
}

async function createFixtureRoot() {
  const root = await mkdtemp(join(tmpdir(), "dbadger-version-"));
  tempRoots.push(root);

  await mkdir(join(root, "src-tauri"), { recursive: true });
  await mkdir(join(root, "src", "lib"), { recursive: true });
  await mkdir(join(root, "src"), { recursive: true });

  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify({ name: "dbadger", version: "0.1.0" }, null, 2)}\n`,
  );
  await writeFile(
    join(root, "package-lock.json"),
    `${JSON.stringify({
      name: "dbadger",
      version: "0.1.0",
      packages: {
        "": {
          name: "dbadger",
          version: "0.1.0",
        },
        "node_modules/example": {
          version: "0.1.0",
        },
      },
    }, null, 2)}\n`,
  );
  await writeFile(
    join(root, "src-tauri", "Cargo.toml"),
    [
      "[package]",
      'name = "dbadger"',
      'version = "0.1.0"',
      "",
      "[dependencies]",
      'example = { version = "0.1.0" }',
      "",
    ].join("\n"),
  );
  await writeFile(
    join(root, "src-tauri", "tauri.conf.json"),
    `${JSON.stringify({ version: "0.1.0" }, null, 2)}\n`,
  );
  await writeFile(
    join(root, "src-tauri", "Cargo.lock"),
    [
      "[[package]]",
      'name = "byteorder-lite"',
      'version = "0.1.0"',
      "",
      "[[package]]",
      'name = "dbadger"',
      'version = "0.1.0"',
      "",
    ].join("\n"),
  );
  await writeFile(
    join(root, "src", "lib", "settings.ts"),
    'const CURRENT_SETTINGS_VERSION: AppSettingsSchemaVersion = "1.0.0";\n',
  );
  await writeFile(
    join(root, "src", "types.ts"),
    'export type AppSettingsSchemaVersion = "1.0.0";\n',
  );
  await writeFile(
    join(root, "README.md"),
    "[![Version](https://img.shields.io/badge/version-0.1.0--alpha-blue)](https://example.test)\n",
  );

  return root;
}

async function readFixture(root: string, path: string) {
  return readFile(join(root, path), "utf8");
}
