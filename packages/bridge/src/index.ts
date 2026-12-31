import { TranslationCache } from "./cache.js";
import { loadBridgeConfig } from "./config.js";
import { OllamaClient } from "./ollama-client.js";
import { createBridgeServer } from "./server.js";

async function main(): Promise<void> {
  const config = await loadBridgeConfig();
  const ollama = new OllamaClient(config.ollamaBaseUrl, config.ollamaKeepAlive);
  const cache = new TranslationCache();
  const server = createBridgeServer({ config, ollama, cache });

  server.listen(config.port, config.host, () => {
    console.log(`[ollama-live-translate-bridge] Listening on http://${config.host}:${config.port}`);
    console.log(`[ollama-live-translate-bridge] Upstream Ollama: ${config.ollamaBaseUrl}`);
    if (config.tokenSource === "generated") {
      console.log(`[ollama-live-translate-bridge] Generated X-Bridge-Token (saved to ${config.tokenFilePath} with 0600 perms):`);
      console.log(`  ${config.token}`);
    } else if (config.tokenSource === "file") {
      console.log(`[ollama-live-translate-bridge] Loaded X-Bridge-Token from ${config.tokenFilePath}`);
    } else {
      console.log(`[ollama-live-translate-bridge] Using X-Bridge-Token from BRIDGE_TOKEN environment variable`);
    }
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[ollama-live-translate-bridge] Fatal startup error:", err);
  process.exit(1);
});
