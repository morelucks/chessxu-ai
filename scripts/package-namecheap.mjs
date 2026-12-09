#!/usr/bin/env node
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "namecheap-deploy");
const zipPath = path.join(rootDir, "chessxu-namecheap.zip");

function run(cmd, extraEnv = {}) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, {
    cwd: rootDir,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv }
  });
}

// 1. Build backend (tsc) and frontend (same-origin Vite bundle)
run("npm run build --workspace=backend");
run("npm run build --workspace=frontend", { VITE_API_BASE_URL: "same-origin" });

// 2. Stage clean Namecheap deployment directory
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

fs.cpSync(path.join(rootDir, "backend", "dist"), path.join(outDir, "dist"), { recursive: true });
fs.cpSync(path.join(rootDir, "frontend", "dist"), path.join(outDir, "public"), { recursive: true });
fs.copyFileSync(path.join(rootDir, "backend", "server.cjs"), path.join(outDir, "server.cjs"));

// 3. Emit lightweight production-only package.json (no devDependencies needed on cPanel)
const backendPkg = JSON.parse(
  fs.readFileSync(path.join(rootDir, "backend", "package.json"), "utf8")
);
const prodPkg = {
  name: "chessxu-ai-app",
  version: backendPkg.version,
  private: true,
  type: "module",
  engines: backendPkg.engines,
  scripts: {
    start: "node server.cjs"
  },
  dependencies: backendPkg.dependencies
};
fs.writeFileSync(path.join(outDir, "package.json"), `${JSON.stringify(prodPkg, null, 2)}\n`);

// 4. Write Namecheap-tailored .env.example
const envTemplate = `# Namecheap Full-Stack Production Configuration (Frontend + API on one domain)
NODE_ENV=production
SQLITE_PATH=./data/chessxu.sqlite
CORS_ORIGIN=https://chessxu.xyz,https://www.chessxu.xyz

# HSK Chain (Testnet: 133 / https://testnet.hsk.xyz | Mainnet: 177 / https://mainnet.hsk.xyz)
HSK_CHAIN_ID=133
HSK_RPC_URL=https://testnet.hsk.xyz

# HSP Mode (sandbox for demo, or live with Coordinator credentials)
HSP_MODE=sandbox
HSP_COORDINATOR_URL=
HSP_API_KEY=
HSP_SUPPORTED_ASSET=USDC
HSP_ASSET_ADDRESS=0x0000000000000000000000000000000000000001
HSP_ASSET_DECIMALS=6

# On-chain TaskReceiptRegistry attestation (dedicated attester key — NEVER the user's payment wallet)
TASK_RECEIPT_REGISTRY_ADDRESS=
ATTESTER_PRIVATE_KEY=

# Optional OpenAI-compatible LLM
LLM_API_KEY=
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
`;
fs.writeFileSync(path.join(outDir, ".env.example"), envTemplate);

// 5. Create chessxu-namecheap.zip using python3 zipfile (cross-platform, zero extra deps)
fs.rmSync(zipPath, { force: true });
execSync(
  `python3 -c '
import os, zipfile
src = ${JSON.stringify(outDir)}
dst = ${JSON.stringify(zipPath)}
with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zf:
    for root, _, files in os.walk(src):
        for f in files:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src)
            zf.write(full, rel)
'`,
  { stdio: "inherit" }
);

const stat = fs.statSync(zipPath);
const kb = (stat.size / 1024).toFixed(1);
console.log(`\n✓ Namecheap bundle ready!`);
console.log(`  Folder: ${outDir}`);
console.log(`  Zip:    ${zipPath} (${kb} KB)`);
console.log(`  Upload chessxu-namecheap.zip to cPanel -> File Manager -> extract into your Node.js app root,`);
console.log(`  set Startup file = server.cjs, click "Run NPM Install", add env vars, and Restart.`);

