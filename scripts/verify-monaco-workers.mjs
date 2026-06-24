import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const assetsDirectory = path.join(root, "dist", "assets");
const tauriConfig = JSON.parse(
  await readFile(path.join(root, "src-tauri", "tauri.conf.json"), "utf8"),
);
const csp = tauriConfig.app?.security?.csp;

if (typeof csp?.["script-src"] !== "string") {
  throw new Error("Tauri script-src CSP is missing.");
}

if (csp["script-src"].includes("'unsafe-eval'")) {
  throw new Error("Tauri script-src must not allow unsafe-eval.");
}

if (!csp?.["worker-src"]?.includes("blob:")) {
  throw new Error("Tauri worker-src must allow Monaco blob workers.");
}

const assets = await readdir(assetsDirectory);
const requiredWorkerPrefixes = [
  "json.worker-",
  "css.worker-",
  "html.worker-",
  "ts.worker-",
];

for (const prefix of requiredWorkerPrefixes) {
  if (!assets.some((asset) => asset.startsWith(prefix) && asset.endsWith(".js"))) {
    throw new Error(`Missing bundled Monaco worker asset: ${prefix}*.js`);
  }
}

const applicationBundle = assets.find(
  (asset) => asset.startsWith("index-") && asset.endsWith(".js"),
);

if (!applicationBundle) {
  throw new Error("Missing production application JavaScript bundle.");
}

const applicationSource = await readFile(
  path.join(assetsDirectory, applicationBundle),
  "utf8",
);

for (const marker of ["MonacoEnvironment", "createObjectURL", "new Blob"]) {
  if (!applicationSource.includes(marker)) {
    throw new Error(`Monaco worker bootstrap marker not found: ${marker}`);
  }
}

console.log("Verified bundled Monaco workers and CSP worker policy.");
