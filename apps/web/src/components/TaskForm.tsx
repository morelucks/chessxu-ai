import { useState, type FormEvent } from "react";
import { Play, ShieldAlert, Sparkles } from "lucide-react";
import type { Hex } from "@proofpay/shared";

interface TaskFormProps {
  payerAddress: Hex;
  chainId: number;
  assetSymbol: string;
  submitting: boolean;
  onSubmit: (payload: {
    title: string;
    prompt: string;
    maxBudget: string;
    payerAddress: Hex;
    chainId: number;
    criteria: {
      minProducts: number;
      requireSources: boolean;
      requireJsonSummary: boolean;
      requiredFields: string[];
    };
  }) => Promise<void>;
}

const DEFAULT_PROMPT =
  "Find a provider to generate a competitor-price report. Pay only after the report includes at least five products, verifiable HTTPS source references, and a valid JSON summary.";

export function TaskForm({
  payerAddress,
  chainId,
  assetSymbol,
  submitting,
  onSubmit
}: TaskFormProps) {
  const [title, setTitle] = useState("Competitor Cloud Pricing Report");
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [maxBudget, setMaxBudget] = useState("1.00");
  const [minProducts, setMinProducts] = useState(5);
  const [requireSources, setRequireSources] = useState(true);
  const [requireJsonSummary, setRequireJsonSummary] = useState(true);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const requiredFields = ["name", "vendor", "price", "currency"];
    if (requireSources) requiredFields.push("sourceUrl");

    await onSubmit({
      title: title.trim(),
      prompt: prompt.trim(),
      maxBudget: maxBudget.trim(),
      payerAddress,
      chainId,
      criteria: {
        minProducts,
        requireSources,
        requireJsonSummary,
        requiredFields
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="card-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">Commission Verified AI Task</h2>
          <p className="text-xs text-slate-400">
            Buyer Agent negotiates quotes, verifies evidence, and prepares an HSP mandate only on pass.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTitle("Competitor Cloud Pricing Report");
              setPrompt(DEFAULT_PROMPT);
              setMaxBudget("1.00");
              setMinProducts(5);
              setRequireSources(true);
              setRequireJsonSummary(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Demo Preset (1.00)
          </button>
          <button
            type="button"
            onClick={() => {
              setTitle("Strict Budget Cap Test");
              setPrompt(DEFAULT_PROMPT);
              setMaxBudget("0.35");
              setMinProducts(5);
              setRequireSources(true);
              setRequireJsonSummary(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Budget Guard (0.35)
          </button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="md:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-300">Task Title</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            minLength={3}
            className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Max Budget ({assetSymbol})
          </label>
          <input
            value={maxBudget}
            onChange={(e) => setMaxBudget(e.target.value)}
            required
            pattern="^\d+(\.\d{1,6})?$"
            className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 font-mono text-sm text-emerald-300 outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium text-slate-300">
          Deliverable Specification
        </label>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          required
          minLength={10}
          rows={2}
          className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-slate-300">
            <span>Min Products</span>
            <input
              type="number"
              min={1}
              max={20}
              value={minProducts}
              onChange={(e) => setMinProducts(Math.max(1, Number(e.target.value) || 1))}
              className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
            />
          </label>
          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={requireSources}
              onChange={(e) => setRequireSources(e.target.checked)}
              className="accent-emerald-500"
            />
            Require HTTPS Sources
          </label>
          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={requireJsonSummary}
              onChange={(e) => setRequireJsonSummary(e.target.checked)}
              className="accent-emerald-500"
            />
            Require JSON Summary
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Play className="h-3.5 w-3.5" />
          {submitting ? "Negotiating & Verifying..." : "Launch Agent Negotiation"}
        </button>
      </div>
    </form>
  );
}
