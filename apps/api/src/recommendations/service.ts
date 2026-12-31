import { PortfolioDecimal, formatDecimal, parseDecimal } from '../portfolio/decimal.ts';
import type { GeminiAnalysisResult } from '../analysis/types.ts';
import type { KrakenAssetPair } from '../kraken/types.ts';
import type {
  PaperQuoteProvider,
  PaperSimulationResult,
  RecommendationCandidateInput,
  RecommendationRecord,
  WorkflowRepository,
} from './types.ts';

const confidenceThresholds = {
  prudent: 80,
  balanced: 65,
  dynamic: 50,
} as const;

export class WorkflowError extends Error {
  constructor(
    readonly kind:
      | 'invalid_recommendation'
      | 'not_found'
      | 'already_decided'
      | 'paper_not_initialized'
      | 'expired'
      | 'invalid_amount'
      | 'invalid_quote'
      | 'price_unavailable'
      | 'insufficient_funds'
      | 'insufficient_position'
      | 'recommendation_limit_reached'
      | 'idempotency_conflict'
      | 'real_execution_disabled'
      | 'already_initialized',
  ) {
    super(kind);
  }
}

function positiveDecimal(value: string, field: string): InstanceType<typeof PortfolioDecimal> {
  const parsed = parseDecimal(value, field);
  if (!parsed.isPositive()) {
    throw new WorkflowError('invalid_recommendation');
  }
  return parsed;
}

function hasEurQuote(pair: KrakenAssetPair): boolean {
  return pair.quoteAssetCode.toUpperCase() === 'ZEUR' ||
    pair.quoteAssetCode.toUpperCase() === 'EUR';
}

export function validateRecommendationCandidate(
  input: RecommendationCandidateInput,
  now: Date,
): Omit<
  RecommendationRecord,
  | 'id'
  | 'decision'
  | 'orderStatus'
  | 'exchangeOrderId'
  | 'createdAt'
  | 'decidedAt'
  | 'decisionReason'
> | undefined {
  const { result } = input;
  if (result.action === 'HOLD') {
    return undefined;
  }
  if (
    result.suggested_eur_amount === null ||
    result.target_price_eur === null ||
    result.confidence_score < 0 ||
    result.confidence_score > 100 ||
    !input.allowedActions.includes(result.action) ||
    result.asset.toUpperCase() !== input.assetCode.toUpperCase() ||
    result.confidence_score < confidenceThresholds[input.riskProfile] ||
    input.pair.status !== 'online' ||
    input.pair.baseAssetCode.toUpperCase() !== input.assetCode.toUpperCase() ||
    !hasEurQuote(input.pair)
  ) {
    throw new WorkflowError('invalid_recommendation');
  }

  const amount = positiveDecimal(String(result.suggested_eur_amount), 'suggested_eur_amount');
  const targetPrice = positiveDecimal(String(result.target_price_eur), 'target_price_eur');
  const feeRate = parseDecimal(input.takerFeeRate, 'taker_fee_rate');
  if (feeRate.isNegative() || feeRate.greaterThanOrEqualTo(1)) {
    throw new WorkflowError('invalid_recommendation');
  }
  const maxOperation = positiveDecimal(input.maxOperationEur, 'max_operation_eur');
  const actionLimit = positiveDecimal(
    result.action === 'BUY' ? input.maxBuyEur : input.maxSellEur,
    'action_limit_eur',
  );
  const availableQuantity = parseDecimal(input.availableAssetQuantity, 'available_quantity');
  const maximumAllowed = PortfolioDecimal.min(maxOperation, actionLimit);
  if (amount.greaterThan(maximumAllowed)) {
    throw new WorkflowError('invalid_recommendation');
  }

  const rawQuantity =
    result.action === 'BUY'
      ? amount.dividedBy(new PortfolioDecimal(1).plus(feeRate).times(targetPrice))
      : amount.dividedBy(targetPrice);
  const quantity = rawQuantity.toDecimalPlaces(input.pair.volumeDecimals, PortfolioDecimal.ROUND_FLOOR);
  const notional = quantity.times(targetPrice);
  const estimatedFee = notional.times(feeRate);
  if (
    !quantity.isPositive() ||
    quantity.lessThan(input.pair.orderMinimum) ||
    (input.pair.costMinimum !== undefined && notional.lessThan(input.pair.costMinimum)) ||
    (result.action === 'BUY' && notional.plus(estimatedFee).greaterThan(amount)) ||
    (result.action === 'SELL' && quantity.greaterThan(availableQuantity))
  ) {
    throw new WorkflowError('invalid_recommendation');
  }

  const expirationMinutes = input.expirationMinutes ?? 30;
  if (!Number.isInteger(expirationMinutes) || expirationMinutes < 1 || expirationMinutes > 1_440) {
    throw new WorkflowError('invalid_recommendation');
  }
  const expiresAt = new Date(now.getTime() + expirationMinutes * 60_000);
  if (!Number.isFinite(expiresAt.getTime())) {
    throw new WorkflowError('invalid_recommendation');
  }

  return {
    analysisRunId: input.analysisRunId,
    assetCode: input.assetCode,
    pairCode: input.pair.pairCode,
    action: result.action,
    marketTrend: result.market_trend,
    confidenceScore: result.confidence_score,
    suggestedEurAmount: formatDecimal(amount, 18),
    targetPriceEur: formatDecimal(targetPrice, 18),
    rationale: result.rationale,
    challengeAndRisks: result.challenge_and_risks,
    newsSentiment: result.news_sentiment,
    expiresAt,
  };
}

export class RecommendationService {
  private readonly repository: WorkflowRepository;
  private readonly now: () => Date;

  constructor(options: { repository: WorkflowRepository; now?: () => Date }) {
    this.repository = options.repository;
    this.now = options.now ?? (() => new Date());
  }

  async create(input: RecommendationCandidateInput): Promise<RecommendationRecord | undefined> {
    const candidate = validateRecommendationCandidate(input, this.now());
    if (candidate === undefined) {
      return undefined;
    }
    return this.repository.createRecommendation(candidate);
  }

  async list(): Promise<RecommendationRecord[]> {
    return this.repository.listRecommendations(this.now());
  }

  async refuse(id: string) {
    const result = await this.repository.refuseRecommendation(id, this.now());
    if (result.status === 'not_found') {
      throw new WorkflowError('not_found');
    }
    if (result.status === 'already_decided') {
      throw new WorkflowError('already_decided');
    }
    return result;
  }

  async approve(_id: string): Promise<never> {
    throw new WorkflowError('real_execution_disabled');
  }
}

export class PaperTradingService {
  private readonly repository: WorkflowRepository;
  private readonly quoteProvider: PaperQuoteProvider;
  private readonly now: () => Date;

  constructor(options: {
    repository: WorkflowRepository;
    quoteProvider: PaperQuoteProvider;
    now?: () => Date;
  }) {
    this.repository = options.repository;
    this.quoteProvider = options.quoteProvider;
    this.now = options.now ?? (() => new Date());
  }

  async initialize(input: { initialCashEur: string; takerFeeRate: string }) {
    const initialCash = positiveDecimal(input.initialCashEur, 'initial_cash_eur');
    const feeRate = parseDecimal(input.takerFeeRate, 'taker_fee_rate');
    if (feeRate.isNegative() || feeRate.greaterThanOrEqualTo(1)) {
      throw new WorkflowError('invalid_amount');
    }
    try {
      return await this.repository.initializePaperPortfolio({
        initialCashEur: formatDecimal(initialCash, 18),
        takerFeeRate: feeRate.toFixed(12),
        initializedAt: this.now(),
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'PAPER_ALREADY_INITIALIZED') {
        throw new WorkflowError('already_initialized');
      }
      throw error;
    }
  }

  async getPortfolio() {
    const portfolio = await this.repository.getPaperPortfolio();
    if (portfolio === undefined) {
      throw new WorkflowError('paper_not_initialized');
    }
    return {
      ...portfolio,
      transactions: await this.repository.listPaperTransactions(),
    };
  }

  async simulate(input: {
    recommendationId: string;
    amountEur?: string;
    idempotencyKey: string;
  }): Promise<PaperSimulationResult> {
    const now = this.now();
    const recommendation = await this.repository.getRecommendation(input.recommendationId);
    if (recommendation === undefined) {
      throw new WorkflowError('not_found');
    }
    if (recommendation.decision === 'expired' || recommendation.expiresAt <= now) {
      return { status: 'expired' };
    }
    const portfolio = await this.repository.getPaperPortfolio();
    if (portfolio === undefined) {
      throw new WorkflowError('paper_not_initialized');
    }

    const requestedAmount = input.amountEur === undefined
      ? positiveDecimal(recommendation.suggestedEurAmount, 'suggested_eur_amount')
      : positiveDecimal(input.amountEur, 'amount_eur');
    if (requestedAmount.greaterThan(recommendation.suggestedEurAmount)) {
      throw new WorkflowError('invalid_amount');
    }

    let quote;
    try {
      quote = await this.quoteProvider.getQuote(recommendation.pairCode);
    } catch {
      throw new WorkflowError('price_unavailable');
    }
    if (
      quote.pair.pairCode !== recommendation.pairCode ||
      quote.pair.baseAssetCode.toUpperCase() !== recommendation.assetCode.toUpperCase() ||
      !hasEurQuote(quote.pair) ||
      quote.pair.status !== 'online' ||
      quote.retrievedAt > now ||
      now.getTime() - quote.retrievedAt.getTime() > 30_000
    ) {
      throw new WorkflowError('invalid_quote');
    }

    const price = positiveDecimal(
      recommendation.action === 'BUY' ? quote.askPrice : quote.bidPrice,
      'market_price',
    );
    const feeRate = parseDecimal(portfolio.takerFeeRate, 'taker_fee_rate');
    const rawQuantity =
      recommendation.action === 'BUY'
        ? requestedAmount.dividedBy(new PortfolioDecimal(1).plus(feeRate).times(price))
        : requestedAmount.dividedBy(price);
    const quantity = rawQuantity.toDecimalPlaces(
      quote.pair.volumeDecimals,
      PortfolioDecimal.ROUND_FLOOR,
    );
    const notional = quantity.times(price);
    const fee = notional.times(feeRate);
    const budget = recommendation.action === 'BUY' ? notional.plus(fee) : notional;
    if (
      !quantity.isPositive() ||
      quantity.lessThan(quote.pair.orderMinimum) ||
      (quote.pair.costMinimum !== undefined && notional.lessThan(quote.pair.costMinimum)) ||
      budget.greaterThan(requestedAmount)
    ) {
      throw new WorkflowError('invalid_amount');
    }

    const result = await this.repository.recordPaperSimulation(
      {
        idempotencyKey: input.idempotencyKey,
        recommendationId: recommendation.id,
        assetCode: recommendation.assetCode,
        pairCode: recommendation.pairCode,
        action: recommendation.action,
        notionalEur: formatDecimal(notional, 18),
        budgetEur: formatDecimal(budget, 18),
        quantity: quantity.toFixed(quote.pair.volumeDecimals),
        priceEur: formatDecimal(price, 18),
        feeEur: formatDecimal(fee, 18),
        feeRate: feeRate.toFixed(12),
        quotedAt: quote.retrievedAt,
      },
      now,
    );

    switch (result.status) {
      case 'expired':
        return result;
      case 'not_found':
        throw new WorkflowError('not_found');
      case 'invalid':
        throw new WorkflowError('invalid_quote');
      case 'insufficient_funds':
        throw new WorkflowError('insufficient_funds');
      case 'insufficient_position':
        throw new WorkflowError('insufficient_position');
      case 'recommendation_limit_reached':
        throw new WorkflowError('recommendation_limit_reached');
      case 'idempotency_conflict':
        throw new WorkflowError('idempotency_conflict');
      case 'recorded':
        return result;
    }
  }
}
