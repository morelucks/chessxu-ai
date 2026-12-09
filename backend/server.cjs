"use strict";

// CommonJS startup bridge for Namecheap cPanel (Phusion Passenger).
// Set "Application startup file" to "server.cjs" in cPanel -> Setup Node.js App.
import("./dist/index.js").catch((err) => {
  console.error("[ChessXU AI] Failed to boot ESM server via server.cjs:", err);
  process.exit(1);
});

