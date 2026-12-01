import { Chess } from "chess.js";
import { z } from "zod";

const hexAddressRegex = /^0x[a-fA-F0-9]{40}$/;
const hexSignatureRegex = /^0x[a-fA-F0-9]{130,}$/;

export const hexAddressSchema = z
  .string()
  .regex(hexAddressRegex, "Must be a valid 20-byte hex EVM address")
  .transform((val) => val as `0x${string}`);

export const taskCriteriaSchema = z.object({
  minProducts: z.number().int().min(1).max(50).default(5),
  requireSources: z.boolean().default(true),
  requireJsonSummary: z.boolean().default(true),
  requiredFields: z
    .array(z.string().min(1))
    .default(["name", "vendor", "price", "currency", "sourceUrl"]),
  customInstructions: z.string().max(1000).optional()
});

export const taskTypeSchema = z.enum(["chess_tactics", "price_report"]);

export const chessTacticsCriteriaSchema = z.object({
  fen: z
    .string()
    .trim()
    .min(10)
    .max(160)
    .superRefine((fen, ctx) => {
      try {
        const game = new Chess(fen);
        if (game.isGameOver() || game.moves().length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "FEN position is already game over or has no legal moves."
          });
        }
      } catch (err) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: err instanceof Error ? `Invalid FEN: ${err.message}` : "Invalid FEN string."
        });
      }
    }),
  goal: z.enum(["checkmate", "legal_best_line"]).default("checkmate"),
  maxPlies: z.number().int().min(1).max(10).default(3),
  requireExplanation: z.boolean().default(true)
});

export const createTaskInputSchema = z.object({
  taskType: taskTypeSchema.default("price_report"),
  title: z.string().min(3).max(120).default("Competitor Price Intelligence Report"),
  prompt: z.string().min(10).max(2000),
  maxBudget: z
    .string()
    .regex(/^\d+(\.\d{1,6})?$/, "Budget must be a positive decimal string with up to 6 decimal places")
    .refine((v) => Number(v) > 0, "Budget must be greater than zero"),
  assetSymbol: z.string().min(1).max(16).default("USDC"),
  assetAddress: hexAddressSchema.default("0x0000000000000000000000000000000000000001"),
  assetDecimals: z.number().int().min(0).max(18).default(6),
  chainId: z.number().int().refine((id) => [177, 133, 31337].includes(id), {
    message: "Chain ID must be HSK Mainnet (177), HSK Testnet (133), or Local Anvil (31337)"
  }),
  payerAddress: hexAddressSchema,
  criteria: taskCriteriaSchema.default({}),
  chessCriteria: chessTacticsCriteriaSchema.optional()
});

export type CreateTaskInput = z.infer<typeof createTaskInputSchema>;

export const chessTacticsSolutionSchema = z.object({
  startFen: z.string().min(10),
  movesSan: z.array(z.string().min(1)).min(1).max(20),
  resultingFen: z.string().min(10),
  pgn: z.string(),
  isCheckmate: z.boolean(),
  evaluation: z.string().min(1),
  explanation: z.string().min(1)
});

export const competitorPriceProductSchema = z.object({
  name: z.string().min(1),
  vendor: z.string().min(1),
  price: z.number().finite().positive(),
  currency: z.string().min(1).max(8),
  sourceUrl: z.string().url().optional(),
  notes: z.string().optional()
});

export const competitorPriceReportSchema = z.object({
  summary: z.string().min(20),
  generatedAt: z.string().min(1),
  methodology: z.string().optional(),
  products: z.array(competitorPriceProductSchema)
});

export const submitSignedMandateSchema = z.object({
  mandateId: z.string().min(1),
  signature: z
    .string()
    .regex(hexSignatureRegex, "Must be a valid EIP-712 hex signature")
    .transform((val) => val as `0x${string}`),
  txHash: z
    .string()
    .regex(/^0x[a-fA-F0-9]{64}$/, "Must be a valid 32-byte transaction hash")
    .transform((val) => val as `0x${string}`)
    .optional()
});

export type SubmitSignedMandateInput = z.infer<typeof submitSignedMandateSchema>;

