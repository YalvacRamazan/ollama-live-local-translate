import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, "..");
const distDir = resolve(pkgRoot, "dist");

async function main() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  const sharedBuildOpts = {
    configFile: false,
    logLevel: "warn",
    resolve: {
      conditions: ["import", "module", "default"],
    },
  };

  // 1. Background event page (ES module)
  await build({
    ...sharedBuildOpts,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      target: "firefox128",
      sourcemap: false,
      lib: {
        entry: resolve(pkgRoot, "src/background/index.ts"),
        formats: ["es"],
        fileName: () => "background.js",
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 2. Content script (self-contained IIFE for Firefox content_scripts compatibility)
  await build({
    ...sharedBuildOpts,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      target: "firefox128",
      sourcemap: false,
      lib: {
        entry: resolve(pkgRoot, "src/content/index.ts"),
        name: "OllamaLiveTranslateContent",
        formats: ["iife"],
        fileName: () => "content.js",
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 3. Popup script (ES module)
  await build({
    ...sharedBuildOpts,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      target: "firefox128",
      sourcemap: false,
      lib: {
        entry: resolve(pkgRoot, "src/popup/popup.ts"),
        formats: ["es"],
        fileName: () => "popup.js",
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // Copy static assets (manifest, icons, popup HTML & CSS)
  await cp(resolve(pkgRoot, "public/manifest.json"), resolve(distDir, "manifest.json"));
  await cp(resolve(pkgRoot, "public/icons"), resolve(distDir, "icons"), { recursive: true });
  await cp(resolve(pkgRoot, "src/popup/popup.html"), resolve(distDir, "popup.html"));
  await cp(resolve(pkgRoot, "src/popup/popup.css"), resolve(distDir, "popup.css"));

  console.log("[extension build] Built Firefox/Zen MV3 bundle in", distDir);
}

main().catch((err) => {
  console.error("[extension build] Failed:", err);
  process.exit(1);
});
