import type { NewsArticle, NewsCollectionStatus, NewsFeedFailure } from '../news/types.ts';

export const recommendationActions = ['BUY', 'SELL', 'HOLD'] as const;
export type RecommendationAction = (typeof recommendationActions)[number];

export interface AnalysisAssetContext {
  assetCode: string;
  availableQuantity: string;
  allowedActions: readonly RecommendationAction[];
  maxBuyEur: string;
  maxSellEur: string;
  indicators: {
    sma20Eur: string | null;
    sma50Eur: string | null;
    rsi14: string | null;
    change24hPct: string | null;
    change7dPct: string | null;
    change30dPct: string | null;
  };
}

export interface AnalysisContext {
  riskProfile: 'prudent' | 'balanced' | 'dynamic';
  availableEur: string;
  maxOperationEur: string;
  assets: readonly AnalysisAssetContext[];
  news: {
    status: NewsCollectionStatus;
    articles: readonly NewsArticle[];
  };
}

export interface GeminiAnalysisResult {
  asset: string;
  action: RecommendationAction;
  market_trend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS';
  confidence_score: number;
  suggested_eur_amount: number | null;
  target_price_eur: number | null;
  rationale: string;
  challenge_and_risks: string;
  news_sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
}

export interface MarketAnalysisProvider {
  readonly model: string;
  readonly promptVersion: string;
  analyze(context: AnalysisContext): Promise<GeminiAnalysisResult>;
}

export type AnalysisRunStatus = 'completed' | 'incomplete' | 'failed';
export type AnalysisErrorKind =
  | 'news_incomplete'
  | 'internal_error'
  | 'missing_api_key'
  | 'authentication'
  | 'model_not_found'
  | 'unsupported_model'
  | 'invalid_context'
  | 'rate_limited'
  | 'unavailable'
  | 'timeout'
  | 'invalid_response'
  | 'request_rejected';

export interface AnalysisAuditRecord {
  status: AnalysisRunStatus;
  model: string;
  promptVersion: string;
  startedAt: Date;
  completedAt: Date;
  newsFailures: readonly NewsFeedFailure[];
  errorKind?: AnalysisErrorKind;
  result?: GeminiAnalysisResult;
  articleIds: readonly string[];
}
