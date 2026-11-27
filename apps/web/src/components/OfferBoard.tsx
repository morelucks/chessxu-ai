import { AlertTriangle, CheckCircle2, Clock, XCircle } from "lucide-react";
import type { ProviderQuote, TaskRecord } from "@proofpay/shared";

interface OfferBoardProps {
  task: TaskRecord;
  quotes: ProviderQuote[];
}

function statusBadge(status: ProviderQuote["status"]) {
  switch (status) {
    case "completed":
      return {
        label: "Verified & Recommended",
        className: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
        Icon: CheckCircle2
      };
    case "rejected_verification":
      return {
        label: "Rejected — Failed Verification",
        className: "border-rose-500/40 bg-rose-500/15 text-rose-300",
        Icon: XCircle
      };
    case "rejected_budget":
      return {
        label: "Rejected — Over Budget",
        className: "border-amber-500/40 bg-amber-500/15 text-amber-300",
        Icon: AlertTriangle
      };
    default:
      return {
        label: status,
        className: "border-slate-700 bg-slate-800/80 text-slate-300",
        Icon: Clock
      };
  }
}

export function OfferBoard({ task, quotes }: OfferBoardProps) {
  const maxBudgetNum = Number(task.maxBudget) || 1;

  return (
    <section className="card-surface p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Provider Quotes & Budget Negotiation
          </h3>
          <p className="text-xs text-slate-400">
            Buyer Agent evaluates offers cheapest-first within your {task.maxBudget}{" "}
            {task.assetSymbol} spending cap.
          </p>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 font-mono text-xs text-slate-300">
          Cap: {task.maxBudget} {task.assetSymbol}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {quotes.map((quote) => {
          const badge = statusBadge(quote.status);
          const BadgeIcon = badge.Icon;
          const pct = Math.min(100, Math.round((Number(quote.price) / maxBudgetNum) * 100));

          return (
            <div
              key={quote.id}
              className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-white">{quote.providerName}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {quote.providerAddress.slice(0, 10)}...{quote.providerAddress.slice(-6)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-base font-bold text-slate-100">
                    {quote.price} <span className="text-xs text-slate-400">{task.assetSymbol}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">~{quote.estimatedSeconds}s ETA</div>
                </div>
              </div>

              <p className="text-xs text-slate-400">{quote.pitch}</p>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Budget utilization</span>
                  <span className="font-mono">{pct}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full ${
                      quote.status === "rejected_budget"
                        ? "bg-amber-500"
                        : quote.status === "completed"
                          ? "bg-emerald-500"
                          : "bg-rose-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <div
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${badge.className}`}
              >
                <BadgeIcon className="h-3.5 w-3.5" />
                {badge.label}
              </div>

              {quote.rejectionReason && (
                <p className="rounded-md border border-slate-800 bg-slate-900/90 p-2.5 text-xs text-slate-300">
                  {quote.rejectionReason}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
