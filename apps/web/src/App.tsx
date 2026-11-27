import { ShieldCheck } from "lucide-react";

export function App() {
  return (
    <div className="min-h-screen px-6 py-10">
      <div className="mx-auto max-w-6xl">
        <header className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">ProofPay AI</h1>
            <p className="text-xs text-slate-400">
              Verify the work. Authorize the spend. Settle on-chain.
            </p>
          </div>
        </header>
      </div>
    </div>
  );
}

