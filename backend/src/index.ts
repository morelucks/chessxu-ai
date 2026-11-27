import { createApp } from "./api/app.js";

const { app, config } = createApp();

app.listen(config.port, () => {
  console.log(
    `[ProofPay API] listening on http://localhost:${config.port} | chain=${config.hskChainId} | hspMode=${config.hspMode} | registry=${config.taskReceiptRegistryAddress ?? "not configured"}`
  );
});
