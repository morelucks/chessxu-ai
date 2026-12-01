import { useState } from "react";
import { KeyRound, Lock, ShieldCheck, Wallet } from "lucide-react";
import { useAccount, useChainId, useSignTypedData, useSwitchChain } from "wagmi";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex, PreparedMandate, TaskRecord } from "../lib/types";

// Standard Foundry/Anvil public test account #0 — strictly for local demos without real funds
export const SANDBOX_DEMO_PRIVATE_KEY: Hex =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
export const SANDBOX_DEMO_ACCOUNT = privateKeyToAccount(SANDBOX_DEMO_PRIVATE_KEY);

interface MandateSignerProps {
  task: TaskRecord;
  mandate: PreparedMandate;
  usingSandboxWallet: boolean;
  settling: boolean;
  onSettle: (mandateId: string, signature: Hex) => Promise<void>;
}

export function MandateSigner({
  task,
  mandate,
  usingSandboxWallet,
  settling,
  onSettle
}: MandateSignerProps) {
  const { address, isConnected } = useAccount();
  const activeChainId = useChainId();
  const { switchChainAsync } = useSwitchChain();
  const { signTypedDataAsync } = useSignTypedData();
  const [signingError, setSigningError] = useState<string | null>(null);
  const [signingLocal, setSigningLocal] = useState(false);

  const isSettled = mandate.status === "settled";
  const walletMatchesPayer =
    isConnected && address?.toLowerCase() === mandate.message.payer.toLowerCase();
  const sandboxMatchesPayer =
    usingSandboxWallet &&
    SANDBOX_DEMO_ACCOUNT.address.toLowerCase() === mandate.message.payer.toLowerCase();
  const walletNeedsChainSwitch =
    walletMatchesPayer && activeChainId !== mandate.typedData.domain.chainId;

  async function handleSignAndSettle() {
    setSigningError(null);
    setSigningLocal(true);
    try {
      const typedDataParams = {
        domain: mandate.typedData.domain,
        types: mandate.typedData.types,
        primaryType: mandate.typedData.primaryType,
        message: {
          taskId: mandate.typedData.message.taskId,
          payer: mandate.typedData.message.payer,
          recipient: mandate.typedData.message.recipient,
          asset: mandate.typedData.message.asset,
          amount: BigInt(mandate.typedData.message.amount),
          nonce: BigInt(mandate.typedData.message.nonce),
          expiry: BigInt(mandate.typedData.message.expiry),
          artifactHash: mandate.typedData.message.artifactHash,
          evidenceHash: mandate.typedData.message.evidenceHash
        }
      } as const;

      let signature: Hex;
      if (walletMatchesPayer) {
        if (activeChainId !== mandate.typedData.domain.chainId) {
          await switchChainAsync({ chainId: mandate.typedData.domain.chainId });
        }
        signature = await signTypedDataAsync(typedDataParams);
      } else if (sandboxMatchesPayer) {
        signature = await SANDBOX_DEMO_ACCOUNT.signTypedData(typedDataParams);
      } else {
        throw new Error(
          `Connected wallet does not match mandate payer ${mandate.message.payer}. Connect that wallet or switch to Sandbox Demo Signer.`
        );
      }

      await onSettle(mandate.id, signature);
    } catch (error) {
      setSigningError(error instanceof Error ? error.message : "Failed to sign EIP-712 mandate");
    } finally {
      setSigningLocal(false);
    }
  }

  return (
    <section className="card-surface border-sky-500/30 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-sky-400" />
          <div>
            <h3 className="text-sm font-semibold text-white">
              HSP EIP-712 Payment Mandate Authorization
            </h3>
            <p className="text-xs text-slate-400">
              Keyless prepare → wallet sign → HSP Coordinator submit. Agents never touch private keys.
            </p>
          </div>
        </div>

        <span
          className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase ${
            isSettled
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : "border-sky-500/40 bg-sky-500/15 text-sky-300"
          }`}
        >
          {mandate.mode} · {mandate.status}
        </span>
      </div>

      <div className="grid gap-2.5 rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 text-xs md:grid-cols-2">
        <div>
          <div className="text-[11px] text-slate-500">Approved Payment Amount</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {mandate.humanAmount} {mandate.assetSymbol}{" "}
            <span className="text-xs font-normal text-slate-500">
              (cap {task.maxBudget} {task.assetSymbol})
            </span>
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Target Network & Expiry</div>
          <div className="font-mono text-xs text-slate-200">
            Chain ID {mandate.message.chainId} · Expires{" "}
            {new Date(mandate.message.expiry * 1000).toLocaleTimeString()}
          </div>
        </div>
        <div className="truncate">
          <div className="text-[11px] text-slate-500">Authorized Payer</div>
          <div className="font-mono text-slate-200">{mandate.message.payer}</div>
        </div>
        <div className="truncate">
          <div className="text-[11px] text-slate-500">Verified Provider Recipient</div>
          <div className="font-mono text-slate-200">{mandate.message.recipient}</div>
        </div>
        <div className="truncate md:col-span-2">
          <div className="text-[11px] text-slate-500">EIP-712 Mandate Hash</div>
          <div className="font-mono text-sky-300">{mandate.mandateHash}</div>
        </div>
      </div>

      {signingError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {signingError}
        </div>
      )}

      {isSettled ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>
            Mandate signed by payer and settled via HSP. Replay and duplicate settlement are locked.
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Lock className="h-3.5 w-3.5 text-slate-500" />
            {walletMatchesPayer ? (
              walletNeedsChainSwitch ? (
                <span className="text-amber-300">
                  Wallet is on chain {activeChainId}; signing will prompt switching to HSK Chain (
                  {mandate.message.chainId}).
                </span>
              ) : (
                <span>Ready to sign via connected browser wallet.</span>
              )
            ) : sandboxMatchesPayer ? (
              <span>
                Using local Sandbox Demo Signer (Anvil #0 — test-only EIP-712 signature, no real funds).
              </span>
            ) : (
              <span className="text-amber-300">
                Switch to the payer wallet ({mandate.message.payer.slice(0, 8)}...) to authorize.
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={settling || signingLocal || (!walletMatchesPayer && !sandboxMatchesPayer)}
            onClick={handleSignAndSettle}
            className="inline-flex items-center gap-2 rounded-lg border border-purple-400/35 bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-purple-500/25 transition hover:from-purple-500 hover:to-indigo-500 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Wallet className="h-3.5 w-3.5" />
            {signingLocal || settling
              ? "Signing & Settling via HSP..."
              : `Sign EIP-712 Mandate & Pay ${mandate.humanAmount} ${mandate.assetSymbol}`}
          </button>
        </div>
      )}
    </section>
  );
}
