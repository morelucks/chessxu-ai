import crypto from "node:crypto";
import {
  computeSha256Hash,
  deriveArtifactHash,
  type CompetitorPriceProduct,
  type CompetitorPriceReport,
  type Hex,
  type ProviderQuote,
  type ProviderSubmission,
  type TaskRecord
} from "../shared/index.js";
import { callLlmJson, type LlmConfig } from "./llm.js";
import {
  CURATED_CHESS_PUZZLES,
  createHallucinatedChessAttempt,
  solveChessTactics
} from "./chessSolver.js";

export interface ProviderAgent {
  id: string;
  name: string;
  address: Hex;
  description: string;
  createQuote(task: TaskRecord): ProviderQuote;
  deliver(
    task: TaskRecord,
    quote: ProviderQuote,
    llmConfig?: LlmConfig
  ): Promise<ProviderSubmission>;
}

const DEFAULT_PRODUCTS: CompetitorPriceProduct[] = [
  {
    name: "CloudCompute Pro Node (8 vCPU)",
    vendor: "NovaCloud",
    price: 79.0,
    currency: "USD",
    sourceUrl: "https://novacloud.example.com/pricing/compute-pro",
    notes: "Includes 16 GB RAM and 320 GB NVMe storage"
  },
  {
    name: "ScaleInstance M8 Standard",
    vendor: "StratosHost",
    price: 84.5,
    currency: "USD",
    sourceUrl: "https://stratoshost.example.com/plans/m8-standard",
    notes: "Monthly on-demand rate with automated backups"
  },
  {
    name: "EdgeServer Core-8",
    vendor: "MeridianOps",
    price: 74.0,
    currency: "USD",
    sourceUrl: "https://meridianops.example.com/catalog/core-8",
    notes: "Lowest base price; egress billed separately"
  },
  {
    name: "HyperCluster Dedicated 8C",
    vendor: "KestrelInfra",
    price: 92.0,
    currency: "USD",
    sourceUrl: "https://kestrelinfra.example.com/dedicated/8c",
    notes: "99.99% SLA with multi-zone failover"
  },
  {
    name: "FlexVM Performance 8x16",
    vendor: "AuroraGrid",
    price: 81.25,
    currency: "USD",
    sourceUrl: "https://auroragrid.example.com/vm/performance-8x16",
    notes: "Spot discount available for annual commitments"
  },
  {
    name: "Atlas Compute Engine v8",
    vendor: "AtlasCloud",
    price: 88.0,
    currency: "USD",
    sourceUrl: "https://atlascloud.example.com/pricing/engine-v8",
    notes: "Includes managed telemetry and Prometheus export"
  }
];

function buildProductsForCount(count: number, includeSources: boolean): CompetitorPriceProduct[] {
  const target = Math.max(count, 5);
  const products: CompetitorPriceProduct[] = [];
  for (let i = 0; i < target; i++) {
    const template = DEFAULT_PRODUCTS[i % DEFAULT_PRODUCTS.length];
    const suffix = i >= DEFAULT_PRODUCTS.length ? ` (Tier ${i + 1})` : "";
    const entry: CompetitorPriceProduct = {
      name: `${template.name}${suffix}`,
      vendor: template.vendor,
      price: Number((template.price + (i >= DEFAULT_PRODUCTS.length ? i * 3.5 : 0)).toFixed(2)),
      currency: template.currency,
      notes: template.notes
    };
    if (includeSources) {
      entry.sourceUrl =
        i >= DEFAULT_PRODUCTS.length
          ? `${template.sourceUrl}?tier=${i + 1}`
          : template.sourceUrl;
    }
    products.push(entry);
  }
  return products;
}

function makeSubmission(
  task: TaskRecord,
  quote: ProviderQuote,
  provider: Pick<ProviderAgent, "id" | "name" | "address">,
  artifact: unknown
): ProviderSubmission {
  return {
    id: `sub_${crypto.randomUUID().slice(0, 12)}`,
    taskId: task.id,
    quoteId: quote.id,
    providerId: provider.id,
    providerName: provider.name,
    providerAddress: provider.address,
    artifact,
    artifactHash: deriveArtifactHash(artifact),
    artifactSha256: computeSha256Hash(artifact),
    submittedAt: new Date().toISOString()
  };
}

/**
 * Provider A: bids aggressively low (0.40) and responds quickly, but omits source
 * citations in its report — demonstrating why verification must precede payment.
 */
export function createAlphaFastProvider(
  address: Hex = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
): ProviderAgent {
  const meta = {
    id: "provider-alpha",
    name: "AlphaFast Scraper",
    address,
    description: "Low-cost rapid market scraper (skips source verification links)"
  };

  return {
    ...meta,
    createQuote(task) {
      const isChess = task.taskType === "chess_tactics";
      return {
        id: `quo_${crypto.randomUUID().slice(0, 12)}`,
        taskId: task.id,
        providerId: meta.id,
        providerName: isChess ? "BlitzLLM Chess Guesser" : meta.name,
        providerAddress: meta.address,
        price: "0.40",
        estimatedSeconds: 3,
        pitch: isChess
          ? "Ultra-fast intuition move prediction (no engine rules verification)."
          : "Fast low-cost pricing scrape delivered in seconds.",
        status: "offered",
        createdAt: new Date().toISOString()
      };
    },
    async deliver(task, quote) {
      if (task.taskType === "chess_tactics") {
        const fen = task.chessCriteria?.fen ?? CURATED_CHESS_PUZZLES[0].fen;
        const artifact = createHallucinatedChessAttempt(fen);
        return makeSubmission(
          task,
          quote,
          { ...meta, name: quote.providerName },
          artifact
        );
      }

      const artifact: CompetitorPriceReport = {
        summary: `Rapid competitor price snapshot for "${task.title}" covering ${task.criteria.minProducts} vendors. Average price is $82.15 USD.`,
        generatedAt: new Date().toISOString(),
        methodology: "Quick cached catalog scrape without external source citations.",
        products: buildProductsForCount(task.criteria.minProducts, false)
      };
      return makeSubmission(task, quote, meta, artifact);
    }
  };
}

/**
 * Provider B: bids higher (0.60) and delivers a full schema-compliant competitor price
 * report with verified HTTP(S) source URLs and JSON summary (optionally LLM-generated).
 */
export function createBetaVerifyProvider(
  address: Hex = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
): ProviderAgent {
  const meta = {
    id: "provider-beta",
    name: "BetaVerify Research",
    address,
    description: "Evidence-backed research agent with structured JSON and source citations"
  };

  return {
    ...meta,
    createQuote(task) {
      const isChess = task.taskType === "chess_tactics";
      return {
        id: `quo_${crypto.randomUUID().slice(0, 12)}`,
        taskId: task.id,
        providerId: meta.id,
        providerName: isChess ? "GrandmasterVerify Engine" : meta.name,
        providerAddress: meta.address,
        price: "0.60",
        estimatedSeconds: 6,
        pitch: isChess
          ? "Exhaustive tactical search with deterministic FIDE move legality and checkmate proof."
          : "Full competitor-price report with audited HTTPS source links and structured JSON summary.",
        status: "offered",
        createdAt: new Date().toISOString()
      };
    },
    async deliver(task, quote, llmConfig) {
      if (task.taskType === "chess_tactics") {
        const fen = task.chessCriteria?.fen ?? CURATED_CHESS_PUZZLES[0].fen;
        const maxPlies = task.chessCriteria?.maxPlies ?? 3;
        const artifact = solveChessTactics(fen, maxPlies);
        return makeSubmission(
          task,
          quote,
          { ...meta, name: quote.providerName },
          artifact
        );
      }

      if (llmConfig?.apiKey) {
        const llmResult = await callLlmJson<CompetitorPriceReport>(llmConfig, [
          {
            role: "system",
            content:
              "You are BetaVerify Research, a structured market research agent. Return ONLY valid JSON matching { summary: string, generatedAt: ISO8601 string, methodology: string, products: [{ name, vendor, price (positive number), currency, sourceUrl (valid https URL), notes }] }."
          },
          {
            role: "user",
            content: `Task: ${task.prompt}\nMinimum unique products: ${task.criteria.minProducts}\nRequire HTTPS sourceUrl on every product: ${task.criteria.requireSources}.`
          }
        ]);

        if (
          llmResult.ok &&
          Array.isArray(llmResult.data.products) &&
          llmResult.data.products.length >= task.criteria.minProducts
        ) {
          return makeSubmission(task, quote, meta, llmResult.data);
        }
      }

      const products = buildProductsForCount(task.criteria.minProducts, true);
      const prices = products.map((p) => p.price);
      const minPrice = Math.min(...prices);
      const maxPrice = Math.max(...prices);
      const avgPrice = Number((prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2));

      const artifact: CompetitorPriceReport = {
        summary: `Verified competitor pricing analysis for "${task.title}" across ${products.length} products (range $${minPrice}–$${maxPrice} USD, average $${avgPrice} USD) with verifiable HTTPS source links for every entry.`,
        generatedAt: new Date().toISOString(),
        methodology:
          "Structured vendor pricing extraction normalized to USD monthly rates with direct source attribution.",
        products
      };
      return makeSubmission(task, quote, meta, artifact);
    }
  };
}

export function createDefaultProviders(): ProviderAgent[] {
  return [createAlphaFastProvider(), createBetaVerifyProvider()];
}
