import type { KrakenAssetPair } from '../kraken/types.ts';
import type { GeminiAnalysisResult } from '../analysis/types.ts';

export type RecommendationDecision = 'pending' | 'approved' | 'refused' | 'expired';
export type RecommendationOrderStatus =
  | 'not_submitted'
  | 'submitted'
  | 'open'
  | 'partially_filled'
  | 'filled'
  | 'cancelled'
  | 'rejected'
  | 'unknown';

export interface RecommendationRecord {
  id: string;
  analysisRunId: string;
  assetCode: string;
  pairCode: string;
  action: 'BUY' | 'SELL';
  marketTrend: string;
  confidenceScore: number;
  suggestedEurAmount: string;
  targetPriceEur: string;
  rationale: string;
  challengeAndRisks: string;
  newsSentiment: string;
  decision: RecommendationDecision;
  orderStatus: RecommendationOrderStatus;
  exchangeOrderId: string | null;
  createdAt: Date;
  expiresAt: Date;
  decidedAt: Date | null;
  decisionReason: string | null;
}

export interface RecommendationCandidateInput {
  analysisRunId: string;
  result: GeminiAnalysisResult;
  assetCode: string;
  riskProfile: 'prudent' | 'balanced' | 'dynamic';
  allowedActions: readonly ('BUY' | 'SELL' | 'HOLD')[];
  maxOperationEur: string;
  maxBuyEur: string;
  maxSellEur: string;
  availableAssetQuantity: string;
  takerFeeRate: string;
  pair: KrakenAssetPair;
  expirationMinutes?: number;
}

export type RecommendationMutationResult =
  | { status: 'updated'; recommendation: RecommendationRecord }
  | { status: 'expired' }
  | { status: 'not_found' }
  | { status: 'already_decided' };

export interface PaperPortfolioSnapshot {
  initialCashEur: string;
  cashBalanceEur: string;
  takerFeeRate: string;
  initializedAt: Date;
  positions: Array<{ assetCode: string; quantity: string }>;
}

export interface PaperTransactionRecord {
  id: string;
  idempotencyKey: string;
  recommendationId: string;
  assetCode: string;
  pairCode: string;
  action: 'BUY' | 'SELL';
  notionalEur: string;
  budgetEur: string;
  quantity: string;
  priceEur: string;
  feeEur: string;
  feeRate: string;
  priceSource: 'kraken-ticker';
  quotedAt: Date;
  createdAt: Date;
}

export interface PaperSimulationInput {
  idempotencyKey: string;
  recommendationId: string;
  assetCode: string;
  pairCode: string;
  action: 'BUY' | 'SELL';
  notionalEur: string;
  budgetEur: string;
  quantity: string;
  priceEur: string;
  feeEur: string;
  feeRate: string;
  quotedAt: Date;
}

export type PaperSimulationResult =
  | { status: 'recorded'; transaction: PaperTransactionRecord; portfolio: PaperPortfolioSnapshot }
  | { status: 'expired' }
  | { status: 'not_found' }
  | { status: 'invalid' }
  | { status: 'insufficient_funds' }
  | { status: 'insufficient_position' }
  | { status: 'recommendation_limit_reached' }
  | { status: 'idempotency_conflict' };

export interface WorkflowRepository {
  createRecommendation(
    input: Omit<
      RecommendationRecord,
      | 'id'
      | 'decision'
      | 'orderStatus'
      | 'exchangeOrderId'
      | 'createdAt'
      | 'decidedAt'
      | 'decisionReason'
    >,
  ): Promise<RecommendationRecord>;
  getRecommendation(id: string): Promise<RecommendationRecord | undefined>;
  listRecommendations(now: Date): Promise<RecommendationRecord[]>;
  refuseRecommendation(id: string, now: Date): Promise<RecommendationMutationResult>;
  initializePaperPortfolio(input: {
    initialCashEur: string;
    takerFeeRate: string;
    initializedAt: Date;
  }): Promise<PaperPortfolioSnapshot>;
  getPaperPortfolio(): Promise<PaperPortfolioSnapshot | undefined>;
  listPaperTransactions(): Promise<PaperTransactionRecord[]>;
  recordPaperSimulation(input: PaperSimulationInput, now: Date): Promise<PaperSimulationResult>;
}

export interface PaperMarketQuote {
  pair: KrakenAssetPair;
  askPrice: string;
  bidPrice: string;
  retrievedAt: Date;
}

export interface PaperQuoteProvider {
  getQuote(pairCode: string): Promise<PaperMarketQuote>;
}
