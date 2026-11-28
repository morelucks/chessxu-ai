import { createApp } from "./api/app.js";

const { app, config, db } = createApp();
const host = process.env.HOST || "0.0.0.0";

const server = app.listen(config.port, host, () => {
  console.log(
    `[ChessXU AI API] listening on http://${host}:${config.port} | chain=${config.hskChainId} | hspMode=${config.hspMode} | registry=${config.taskReceiptRegistryAddress ?? "not configured"}`
  );
});

function shutdown(signal: string) {
  console.log(`[ChessXU AI API] received ${signal}, shutting down...`);
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore close errors on shutdown
    }
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

