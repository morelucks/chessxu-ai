export type Hex = `0x${string}`;

export type TaskStatus =
  | "created"
  | "quoting"
  | "verifying"
  | "rejected"
  | "verified"
  | "mandate_prepared"
  | "settling"
  | "settled"
  | "attested"
  | "failed";

export type TaskType = "chess_tactics" | "price_report";

export interface TaskCriteria {
  minProducts: number;
  requireSources: boolean;
  requireJsonSummary: boolean;
  requiredFields: string[];
  customInstructions?: string;
}

export interface ChessTacticsCriteria {
  fen: string;
  goal: "checkmate" | "legal_best_line";
  maxPlies: number;
  requireExplanation: boolean;
}

export interface ChessTacticsSolution {
  startFen: string;
  movesSan: string[];
  resultingFen: string;
  pgn: string;
  isCheckmate: boolean;
  evaluation: string;
  explanation: string;
}

export interface TaskRecord {
  id: string;
  taskIdBytes32: Hex;
  taskType: TaskType;
  title: string;
  prompt: string;
  maxBudget: string;
  assetSymbol: string;
  assetAddress: Hex;
  assetDecimals: number;
  chainId: number;
  payerAddress: Hex;
  criteria: TaskCriteria;
  chessCriteria?: ChessTacticsCriteria;
  status: TaskStatus;
  selectedProviderId?: string;
  selectedQuoteId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderQuote {
  id: string;
  taskId: string;
  providerId: string;
  providerName: string;
  providerAddress: Hex;
  price: string;
  estimatedSeconds: number;
  pitch: string;
  status: "offered" | "selected" | "rejected_budget" | "rejected_verification" | "completed";
  rejectionReason?: string;
  createdAt: string;
}

export interface CompetitorPriceProduct {
  name: string;
  vendor: string;
  price: number;
  currency: string;
  sourceUrl?: string;
  notes?: string;
}

export interface CompetitorPriceReport {
  summary: string;
  generatedAt: string;
  methodology?: string;
  products: CompetitorPriceProduct[];
}

export interface ProviderSubmission {
  id: string;
  taskId: string;
  quoteId: string;
  providerId: string;
  providerName: string;
  providerAddress: Hex;
  artifact: unknown;
  artifactHash: Hex;
  artifactSha256: Hex;
  submittedAt: string;
}

export interface VerificationCheck {
  id: string;
  label: string;
  passed: boolean;
  deterministic: boolean;
  reason: string;
}

export interface VerificationResult {
  id: string;
  taskId: string;
  submissionId: string;
  providerId: string;
  passed: boolean;
  score: number;
  summary: string;
  checks: VerificationCheck[];
  llmReview?: {
    used: boolean;
    model?: string;
    verdict: "approve" | "flag" | "skipped";
    reasoning: string;
  };
  evidenceHash: Hex;
  verifiedAt: string;
}

export interface HspMandateMessage {
  mandateId: string;
  taskId: Hex;
  payer: Hex;
  recipient: Hex;
  asset: Hex;
  amount: string; // base units as stringified uint256
  chainId: number;
  nonce: string;
  expiry: number; // unix timestamp in seconds
  artifactHash: Hex;
  evidenceHash: Hex;
}

export interface HspTypedData {
  domain: {
    name: string;
    version: string;
    chainId: number;
    verifyingContract: Hex;
  };
  types: {
    PaymentMandate: ReadonlyArray<{ name: string; type: string }>;
  };
  primaryType: "PaymentMandate";
  message: {
    taskId: Hex;
    payer: Hex;
    recipient: Hex;
    asset: Hex;
    amount: string;
    nonce: string;
    expiry: string;
    artifactHash: Hex;
    evidenceHash: Hex;
  };
}

export interface PreparedMandate {
  id: string;
  taskId: string;
  quoteId: string;
  submissionId: string;
  verificationId: string;
  idempotencyKey: Hex;
  mandateHash: Hex;
  mode: "live" | "sandbox";
  assetSymbol: string;
  assetDecimals: number;
  humanAmount: string;
  message: HspMandateMessage;
  typedData: HspTypedData;
  status: "prepared" | "signed" | "settled" | "failed" | "expired";
  signature?: Hex;
  createdAt: string;
}

export interface SettlementResult {
  id: string;
  taskId: string;
  mandateId: string;
  mandateHash: Hex;
  mode: "live" | "sandbox";
  status: "pending" | "settled" | "failed";
  settlementRef: Hex;
  txHash?: Hex;
  explorerUrl?: string | null;
  verifiedOnChain: boolean;
  coordinatorReference: string;
  settledAt: string;
  rawDetails?: Record<string, unknown>;
}

export interface OnChainReceiptRecord {
  id: string;
  taskId: string;
  taskIdBytes32: Hex;
  registryAddress: Hex;
  chainId: number;
  txHash: Hex;
  blockNumber: number;
  attesterAddress: Hex;
  artifactHash: Hex;
  evidenceHash: Hex;
  mandateHash: Hex;
  settlementRef: Hex;
  explorerUrl?: string | null;
  attestedAt: string;
}

export interface AuditEvent {
  id: string;
  taskId: string;
  type: string;
  actor: string;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface TaskDetailResponse {
  task: TaskRecord;
  quotes: ProviderQuote[];
  submissions: ProviderSubmission[];
  verifications: VerificationResult[];
  mandate?: PreparedMandate;
  settlement?: SettlementResult;
  receipt?: OnChainReceiptRecord;
  auditTrail: AuditEvent[];
}

