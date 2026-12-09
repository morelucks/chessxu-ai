import { createApp } from "./api/app.js";

const { app, config, db } = createApp();
const host = process.env.HOST?.trim();

const onListening = () => {
  const bindLabel = host ? `http://${host}:${config.port}` : `port ${config.port}`;
  console.log(
    `[ChessXU AI] listening on ${bindLabel} | chain=${config.hskChainId} | hspMode=${config.hspMode} | frontend=${config.staticDir ? "bundled" : "api-only"} | registry=${config.taskReceiptRegistryAddress ?? "not configured"}`
  );
};

// Omitting host when HOST is unset ensures seamless compatibility with Phusion Passenger (Namecheap cPanel)
const server = host
  ? app.listen(config.port, host, onListening)
  : app.listen(config.port, onListening);

function shutdown(signal: string) {
  console.log(`[ChessXU AI] received ${signal}, shutting down...`);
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
