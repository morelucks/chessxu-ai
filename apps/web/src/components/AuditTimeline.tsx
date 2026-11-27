import { History } from "lucide-react";
import type { AuditEvent } from "@proofpay/shared";

interface AuditTimelineProps {
  events: AuditEvent[];
}

export function AuditTimeline({ events }: AuditTimelineProps) {
  return (
    <section className="card-surface p-5 space-y-4">
      <div className="flex items-center gap-2">
        <History className="h-4 w-4 text-slate-400" />
        <div>
          <h3 className="text-sm font-semibold text-white">End-to-End Audit Trail</h3>
          <p className="text-xs text-slate-400">
            Immutable log connecting task specification, rejected offers, evidence hashes, and settlement.
          </p>
        </div>
      </div>

      <ol className="relative ml-2 border-l border-slate-800 space-y-3 pl-5">
        {events.map((event) => {
          const isNegative =
            event.type.includes("REJECTED") ||
            event.type.includes("FAILED") ||
            event.type.includes("EXHAUSTED");
          const isPositive =
            event.type.includes("PASSED") ||
            event.type.includes("SETTLED") ||
            event.type.includes("ATTESTED");

          return (
            <li key={event.id} className="relative">
              <span
                className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-slate-950 ${
                  isNegative
                    ? "bg-rose-400"
                    : isPositive
                      ? "bg-emerald-400"
                      : "bg-sky-400"
                }`}
              />
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono font-medium text-slate-200">
                  {event.type}
                </span>
                <span className="font-mono text-slate-500">by {event.actor}</span>
                <span className="ml-auto font-mono text-slate-500">
                  {new Date(event.createdAt).toLocaleTimeString()}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-300">{event.summary}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
