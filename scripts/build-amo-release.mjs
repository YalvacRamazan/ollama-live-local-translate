import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");
const releasesDir = resolve(repoRoot, "releases");

const SOURCE_ARCHIVE_PATHS = [
  "package.json",
  "package-lock.json",
  "tsconfig.base.json",
  "README.md",
  "AMO_BUILD_INSTRUCTIONS.md",
  "packages/shared",
  "packages/extension",
  "packages/bridge/package.json",
];

function run(cmd, args) {
  execFileSync(cmd, args, { cwd: repoRoot, stdio: "inherit" });
}

async function sha256File(filePath) {
  const data = await readFile(filePath);
  return createHash("sha256").update(data).digest("hex");
}

async function main() {
  const dirty = execFileSync(
    "git",
    ["status", "--porcelain", "--", ...SOURCE_ARCHIVE_PATHS],
    { cwd: repoRoot, encoding: "utf8" },
  ).trim();

  if (dirty.length > 0) {
    console.error(
      "[release:amo] Uncommitted changes detected in extension/shared sources:\n" +
        dirty +
        "\nCommit them first so git archive produces an exact reproducible source ZIP matching the XPI.",
    );
    process.exit(1);
  }

  const manifestRaw = await readFile(
    resolve(repoRoot, "packages/extension/public/manifest.json"),
    "utf8",
  );
  const manifest = JSON.parse(manifestRaw);
  const version = manifest.version;
  if (typeof version !== "string" || version.length === 0) {
    throw new Error("Could not read extension version from manifest.json");
  }

  await mkdir(releasesDir, { recursive: true });

  // 1. Deterministic build, web-ext lint, and XPI package
  run("npm", ["run", "build:amo"]);

  const builtXpi = resolve(
    repoRoot,
    `packages/extension/web-ext-artifacts/ollama-live-translate-${version}.xpi`,
  );
  const releaseXpiName = `ollama-live-translate-v${version}.xpi`;
  const releaseXpiPath = resolve(releasesDir, releaseXpiName);
  await copyFile(builtXpi, releaseXpiPath);

  // 2. Clean AMO source code archive via git archive (never includes .env, .bridge-token, node_modules, dist, .git)
  const releaseSourceName = `ollama-live-translate-v${version}-source.zip`;
  const releaseSourcePath = resolve(releasesDir, releaseSourceName);
  run("git", [
    "archive",
    "--format=zip",
    `--prefix=ollama-live-translate-v${version}-source/`,
    `--output=${releaseSourcePath}`,
    "HEAD",
    "--",
    ...SOURCE_ARCHIVE_PATHS,
  ]);

  // 3. Checksums
  const xpiHash = await sha256File(releaseXpiPath);
  const srcHash = await sha256File(releaseSourcePath);
  const checksumsPath = resolve(releasesDir, "SHA256SUMS.txt");
  await writeFile(
    checksumsPath,
    `${xpiHash}  ${releaseXpiName}\n${srcHash}  ${releaseSourceName}\n`,
    "utf8",
  );

  console.log("\n[release:amo] Release artifacts ready in releases/:");
  console.log(`  - ${releaseXpiName} (${xpiHash.slice(0, 12)}...)`);
  console.log(`  - ${releaseSourceName} (${srcHash.slice(0, 12)}...)`);
  console.log("  - SHA256SUMS.txt");
}

main().catch((err) => {
  console.error("[release:amo] Failed:", err);
  process.exit(1);
});
