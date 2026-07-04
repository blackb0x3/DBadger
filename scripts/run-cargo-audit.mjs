import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const auditConfigPath = "src-tauri/audit.toml";
const auditConfig = readFileSync(auditConfigPath, "utf8");
const ignoredAdvisories = [
  ...new Set(
    [...auditConfig.matchAll(/"((?:RUSTSEC)-\d{4}-\d{4})"/g)].map(
      ([, advisoryId]) => advisoryId,
    ),
  ),
];

const args = [
  "audit",
  "--file",
  "src-tauri/Cargo.lock",
  "--deny",
  "warnings",
];

for (const advisoryId of ignoredAdvisories) {
  args.push("--ignore", advisoryId);
}

const result = spawnSync("cargo", args, {
  shell: process.platform === "win32",
  stdio: "inherit",
});

process.exit(result.status ?? 1);
