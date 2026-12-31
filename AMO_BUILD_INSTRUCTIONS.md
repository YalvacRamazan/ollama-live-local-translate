# Mozilla Add-ons (AMO) Build Instructions — Ollama Live Translate

## Build Environment
- **OS:** Ubuntu Linux (standard LTS)
- **Node.js:** v22 LTS (tested with Node.js v22+ / v26)
- **Package Manager:** `npm` (uses the included `package-lock.json`)

## Exact Build Steps

1. Extract this source archive and open a terminal in the extracted root directory.
2. Install exact locked dependencies:
   ```bash
   npm ci
   ```
3. Build, lint, and package the Firefox extension:
   ```bash
   npm run build:amo
   ```

## Output Locations
- Unpacked extension directory: `packages/extension/dist/`
- Packaged `.xpi` archive: `packages/extension/web-ext-artifacts/ollama-live-translate-<version>.xpi`

## Notes for Reviewers
- `packages/extension/scripts/generate-icons.mjs` deterministically generates the PNG icons (`16x16`, `48x48`, `128x128`) using Node's built-in `node:zlib`.
- `packages/extension/scripts/build.mjs` runs Vite programmatically to produce `background.js` (ES module), `content.js` (self-contained IIFE), and `popup.js` (ES module) with no obfuscation and no dynamic hashes.
- `packages/shared` contains shared TypeScript types and validation helpers imported at build time.
- `packages/bridge/package.json` is included solely so `npm ci` can resolve the npm workspace lockfile (`package-lock.json`); the local bridge server is not part of the browser extension bundle.
- All extension UI text is rendered strictly via `textContent` inside a closed Shadow DOM (zero `innerHTML` usage).
