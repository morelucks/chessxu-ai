import { useState } from "react";
import { CheckCircle2, ExternalLink, FileCheck2, Link2, RefreshCw } from "lucide-react";
import type { OnChainReceiptRecord, SettlementResult } from "../lib/types";
import { api, type OnChainReceiptCheckResponse } from "../lib/api";

interface ReceiptCardProps {
  taskId: string;
  settlement?: SettlementResult;
  receipt?: OnChainReceiptRecord;
  registryConfigured: boolean;
  onAttest: () => Promise<void>;
}

export function ReceiptCard({
  taskId,
  settlement,
  receipt,
  registryConfigured,
  onAttest
}: ReceiptCardProps) {
  const [attesting, setAttesting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [onChainCheck, setOnChainCheck] = useState<OnChainReceiptCheckResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!settlement) return null;

  async function handleAttest() {
    setError(null);
    setAttesting(true);
    try {
      await onAttest();
    } catch (err) {
      setError(err instanceof Error ? err.message : "On-chain attestation failed");
    } finally {
      setAttesting(false);
    }
  }

  async function handleVerifyOnChain() {
    setError(null);
    setVerifying(true);
    try {
      const res = await api.verifyOnChainReceipt(taskId);
      setOnChainCheck(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read TaskReceiptRegistry");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <section className="card-surface border-emerald-500/35 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-emerald-400" />
          <div>
            <h3 className="text-sm font-semibold text-white">
              Verified HSP Settlement & On-Chain Receipt
            </h3>
            <p className="text-xs text-slate-400">
              Links verified deliverable hash, evidence hash, and HSP settlement reference on HSK Chain.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] uppercase text-emerald-300">
          {settlement.mode} · {settlement.status}
        </span>
      </div>

      <div className="grid gap-2.5 rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 text-xs md:grid-cols-2">
        <div className="truncate">
          <div className="text-[11px] text-slate-500">Coordinator Reference</div>
          <div className="font-mono text-slate-200">{settlement.coordinatorReference}</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">On-Chain Settlement Proof</div>
          <div className="font-mono text-slate-200">
            {settlement.verifiedOnChain
              ? "Verified on RPC"
              : settlement.mode === "sandbox"
                ? "Sandbox EIP-712 verified"
                : "Pending RPC confirmation"}
          </div>
        </div>
        <div className="truncate md:col-span-2">
          <div className="text-[11px] text-slate-500">Settlement Reference Hash</div>
          <div className="font-mono text-emerald-300">{settlement.settlementRef}</div>
        </div>
        {settlement.txHash && (
          <div className="truncate md:col-span-2">
            <div className="text-[11px] text-slate-500">Settlement Tx Hash</div>
            <div className="flex items-center gap-2 font-mono text-sky-300">
              <span className="truncate">{settlement.txHash}</span>
              {settlement.explorerUrl && (
                <a
                  href={settlement.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-xs text-sky-400 hover:underline"
                >
                  Explorer <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {receipt ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3.5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Attested on TaskReceiptRegistry (Block #{receipt.blockNumber})
            </div>
            <div className="flex items-center gap-2">
              {receipt.explorerUrl && (
                <a
                  href={receipt.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                >
                  View on HSK Explorer
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <button
                type="button"
                disabled={verifying}
                onClick={handleVerifyOnChain}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
              >
                <RefreshCw className={`h-3 w-3 ${verifying ? "animate-spin" : ""}`} />
                Verify Live Contract State
              </button>
            </div>
          </div>

          <div className="grid gap-2 font-mono text-[11px] text-slate-300 md:grid-cols-2">
            <div className="truncate">
              <span className="text-slate-500">Registry: </span>
              {receipt.registryAddress}
            </div>
            <div className="truncate">
              <span className="text-slate-500">Attester: </span>
              {receipt.attesterAddress}
            </div>
            <div className="truncate md:col-span-2">
              <span className="text-slate-500">Attestation Tx: </span>
              {receipt.txHash}
            </div>
          </div>

          {onChainCheck?.exists && onChainCheck.receipt && (
            <div className="rounded border border-emerald-500/30 bg-slate-950/80 p-2.5 font-mono text-[11px] text-emerald-300">
              Live RPC Readback Confirmed · Mandate {onChainCheck.receipt.mandateHash.slice(0, 18)}
              ... · Amount {onChainCheck.receipt.amount} base units · RecordedAt{" "}
              {new Date(onChainCheck.receipt.recordedAt * 1000).toISOString()}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
          <div className="flex items-center gap-2 text-slate-400">
            <Link2 className="h-4 w-4 text-slate-500" />
            {registryConfigured ? (
              <span>Ready to attest immutable task receipt on TaskReceiptRegistry.</span>
            ) : (
              <span>
                On-chain attester not configured yet. Deploy{" "}
                <code className="font-mono text-slate-200">TaskReceiptRegistry.sol</code> and set{" "}
                <code className="font-mono text-slate-200">TASK_RECEIPT_REGISTRY_ADDRESS</code> +{" "}
                <code className="font-mono text-slate-200">ATTESTER_PRIVATE_KEY</code> in{" "}
                <code className="font-mono text-slate-200">.env</code>.
              </span>
            )}
          </div>
          {registryConfigured && (
            <button
              type="button"
              disabled={attesting}
              onClick={handleAttest}
              className="rounded-lg border border-emerald-400/30 bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-md transition hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50"
            >
              {attesting ? "Attesting On-Chain..." : "Attest Receipt On-Chain"}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}
    </section>
  );
}
