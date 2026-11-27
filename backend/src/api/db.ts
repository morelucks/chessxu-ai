import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

export type SqliteDatabase = Database.Database;

export function openDatabase(sqlitePath: string): SqliteDatabase {
  if (sqlitePath !== ":memory:") {
    const dir = path.dirname(sqlitePath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(sqlitePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      task_id_bytes32 TEXT NOT NULL UNIQUE,
      task_type TEXT NOT NULL DEFAULT 'price_report',
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      max_budget TEXT NOT NULL,
      asset_symbol TEXT NOT NULL,
      asset_address TEXT NOT NULL,
      asset_decimals INTEGER NOT NULL,
      chain_id INTEGER NOT NULL,
      payer_address TEXT NOT NULL,
      criteria_json TEXT NOT NULL,
      chess_criteria_json TEXT,
      status TEXT NOT NULL,
      selected_provider_id TEXT,
      selected_quote_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      provider_id TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      provider_address TEXT NOT NULL,
      price TEXT NOT NULL,
      estimated_seconds INTEGER NOT NULL,
      pitch TEXT NOT NULL,
      status TEXT NOT NULL,
      rejection_reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      quote_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      provider_address TEXT NOT NULL,
      artifact_json TEXT NOT NULL,
      artifact_hash TEXT NOT NULL,
      artifact_sha256 TEXT NOT NULL,
      submitted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      submission_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      passed INTEGER NOT NULL,
      score INTEGER NOT NULL,
      summary TEXT NOT NULL,
      checks_json TEXT NOT NULL,
      llm_review_json TEXT,
      evidence_hash TEXT NOT NULL,
      verified_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mandates (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
      quote_id TEXT NOT NULL,
      submission_id TEXT NOT NULL,
      verification_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      mandate_hash TEXT NOT NULL UNIQUE,
      mode TEXT NOT NULL,
      asset_symbol TEXT NOT NULL,
      asset_decimals INTEGER NOT NULL,
      human_amount TEXT NOT NULL,
      message_json TEXT NOT NULL,
      typed_data_json TEXT NOT NULL,
      status TEXT NOT NULL,
      signature TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settlements (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
      mandate_id TEXT NOT NULL UNIQUE,
      mandate_hash TEXT NOT NULL,
      mode TEXT NOT NULL,
      status TEXT NOT NULL,
      settlement_ref TEXT NOT NULL,
      tx_hash TEXT,
      explorer_url TEXT,
      verified_on_chain INTEGER NOT NULL,
      coordinator_reference TEXT NOT NULL,
      settled_at TEXT NOT NULL,
      raw_details_json TEXT
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
      task_id_bytes32 TEXT NOT NULL UNIQUE,
      registry_address TEXT NOT NULL,
      chain_id INTEGER NOT NULL,
      tx_hash TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      attester_address TEXT NOT NULL,
      artifact_hash TEXT NOT NULL,
      evidence_hash TEXT NOT NULL,
      mandate_hash TEXT NOT NULL UNIQUE,
      settlement_ref TEXT NOT NULL,
      explorer_url TEXT,
      attested_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      actor TEXT NOT NULL,
      summary TEXT NOT NULL,
      metadata_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_quotes_task ON quotes(task_id);
    CREATE INDEX IF NOT EXISTS idx_submissions_task ON submissions(task_id);
    CREATE INDEX IF NOT EXISTS idx_verifications_task ON verifications(task_id);
    CREATE INDEX IF NOT EXISTS idx_audit_task ON audit_events(task_id);
  `);

  // Safe migration for pre-existing local SQLite databases
  const taskCols = (db.prepare("PRAGMA table_info(tasks)").all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!taskCols.includes("task_type")) {
    db.exec("ALTER TABLE tasks ADD COLUMN task_type TEXT NOT NULL DEFAULT 'price_report'");
  }
  if (!taskCols.includes("chess_criteria_json")) {
    db.exec("ALTER TABLE tasks ADD COLUMN chess_criteria_json TEXT");
  }

  return db;
}

