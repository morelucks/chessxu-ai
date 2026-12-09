# Hosting ChessXU AI (Frontend + Backend) on Namecheap

ChessXU AI supports **single-host full-stack mode**: the Node.js Express server serves both the React frontend (`public/`) and the REST API (`/api/*`) from the **same domain (`https://chessxu.xyz`)** — zero CORS headaches, zero separate backend URL config, and persistent SQLite storage on Namecheap's disk.

---

## Step 0 — Build the All-in-One Namecheap Bundle Locally

From the repository root:

```bash
npm run build:namecheap
```

This compiles both `backend/` and `frontend/` (configured for same-origin `/api/*`) and produces:
- `namecheap-deploy/` — clean production folder (`dist/`, `public/`, `server.cjs`, `package.json`, `.env.example`)
- `chessxu-namecheap.zip` — ready to upload directly into Namecheap cPanel

---

## Option A — Namecheap Shared Hosting (cPanel: Setup Node.js App)

> **Important DNS Note:** If `chessxu.xyz` is currently pointed to Vercel (`64.29.17.65` / `216.198.79.65`), switch its nameservers in **Namecheap → Domain List → Manage → Nameservers** to **Namecheap Web Hosting DNS** (or point the `A` record to your Namecheap cPanel Server IP) and enable **AutoSSL** in cPanel → **SSL/TLS Status**.

### 1. Upload & Extract the Bundle
1. Log in to **Namecheap cPanel → File Manager**.
2. In your home directory (`/home/<your_cpanel_user>/`), click **+ Folder** and create **`chessxu-app`** *(keep it outside `public_html`)*.
3. Open `chessxu-app`, click **Upload**, and upload **`chessxu-namecheap.zip`**.
4. Right-click `chessxu-namecheap.zip` → **Extract** (extract directly into `/home/<your_cpanel_user>/chessxu-app`), then delete the `.zip` file.
5. Verify the folder now contains: `server.cjs`, `package.json`, `dist/`, `public/`, `.env.example`.

### 2. Create the Node.js App in cPanel
1. Go to **cPanel → Software → Setup Node.js App → Create Application**.
2. Configure:
   - **Node.js version:** `22.x` (or `20.x` if 22 isn't listed — avoid 24+)
   - **Application mode:** `Production`
   - **Application root:** `chessxu-app`
   - **Application URL:** `chessxu.xyz` (or a subdomain like `app.chessxu.xyz`)
   - **Application startup file:** `server.cjs` *(critical: Phusion Passenger requires this CommonJS bridge to boot our ES module backend)*
3. Click **Create**.

### 3. Install Production Dependencies
1. Stay in **Setup Node.js App** for your new app.
2. Click **Run NPM Install** (installs only the 7 lightweight backend runtime dependencies — takes ~20–40s).

### 4. Add Environment Variables
In the **Environment variables** section on the same cPanel page (or create `/home/<your_cpanel_user>/chessxu-app/.env`), add:

```dotenv
NODE_ENV=production
SQLITE_PATH=./data/chessxu.sqlite
CORS_ORIGIN=https://chessxu.xyz,https://www.chessxu.xyz
HSK_CHAIN_ID=133
HSK_RPC_URL=https://testnet.hsk.xyz
HSP_MODE=sandbox
```

*(When you deploy `TaskReceiptRegistry.sol` to HSK Mainnet `177`, update `HSK_CHAIN_ID=177`, `HSK_RPC_URL=https://mainnet.hsk.xyz`, and add `TASK_RECEIPT_REGISTRY_ADDRESS` + `ATTESTER_PRIVATE_KEY`.)*

### 5. Start & Verify
1. Click **Save** and then **Restart** at the top of **Setup Node.js App**.
2. Visit **`https://chessxu.xyz/api/health`** — you should see `{"status":"ok","service":"chessxu-api",...}`.
3. Visit **`https://chessxu.xyz`** — the full 3D ChessXU AI Arena loads and connects directly to `/api/*` with a green status badge!

> **Troubleshooting `better-sqlite3` on Shared Hosting:** If `Run NPM Install` prints a `node-gyp` / `glibc` error on older CloudLinux servers, open **cPanel → Terminal**, activate the Node.js virtual environment shown at the top of **Setup Node.js App**, and inspect `stderr.log` — or switch to Node `20.x` in the dropdown and re-run `Run NPM Install`.

---

## Option B — Namecheap VPS (Ubuntu + PM2 + Nginx + HTTPS)

If you have a **Namecheap Pulsar / Quasar VPS** with root SSH:

```bash
# 1. Install Node 22 LTS, PM2, Nginx, Certbot
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx certbot python3-certbot-nginx unzip
sudo npm install -g pm2

# 2. Upload chessxu-namecheap.zip via scp, then unpack on the VPS
mkdir -p /var/www/chessxu-ai && cd /var/www/chessxu-ai
unzip ~/chessxu-namecheap.zip
npm install --omit=dev
cp .env.example .env
# Edit .env with your HSK Chain / HSP / TaskReceiptRegistry settings
nano .env

# 3. Start persistently with PM2
PORT=4000 pm2 start server.cjs --name chessxu-ai
pm2 save && pm2 startup
```

Configure Nginx (`/etc/nginx/sites-available/chessxu.xyz`):

```nginx
server {
    listen 80;
    server_name chessxu.xyz www.chessxu.xyz;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable Nginx + free Let's Encrypt HTTPS:

```bash
sudo ln -s /etc/nginx/sites-available/chessxu.xyz /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d chessxu.xyz -d www.chessxu.xyz
```

