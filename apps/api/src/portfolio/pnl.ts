import { PortfolioDecimal, formatDecimal, parseDecimal } from './decimal.ts';
import type { KrakenAsset, KrakenAssetPair, KrakenTrade } from '../kraken/types.ts';
import { resolveKrakenAsset, resolveKrakenPair } from '../kraken/rest-client.ts';
import type { CalculationStatus, PortfolioIssue, PortfolioKind } from './types.ts';

const ZERO = new PortfolioDecimal(0);
const ONE_HUNDRED = new PortfolioDecimal(100);

export interface PortfolioExecution {
  id: string;
  portfolio: PortfolioKind;
  source: 'kraken-trades' | 'paper-transactions';
  assetCode: string;
  side: 'buy' | 'sell';
  quantity: string;
  grossValueEur: string | null;
  feeEur: string | null;
  executedAt: number;
  quality: CalculationStatus;
  quoteConversion?: {
    source: string;
    observedAt: string;
    retrievedAt: string;
    pairCode?: string;
  };
}

export interface HistoricalEurConversion {
  rate: string;
  source: 'kraken-ticker' | 'kraken-ohlc';
  pairCode: string;
  observedAt: string;
  retrievedAt: string;
}

export interface KrakenTradeNormalization {
  executions: PortfolioExecution[];
  historyComplete: boolean;
  dataComplete: boolean;
  issues: PortfolioIssue[];
}

export interface OpeningPosition {
  quantity: string;
  grossCostEur: string;
  netCostEur: string;
  source: string;
}

export interface PositionPnlInput {
  portfolio: PortfolioKind;
  assetCode: string;
  pairs: readonly KrakenAssetPair[];
  assets: readonly KrakenAsset[];
  currentQuantity: string;
  executions: readonly PortfolioExecution[];
  historyComplete: boolean;
  dataComplete: boolean;
  historyIssues?: readonly PortfolioIssue[];
  openingPosition?: OpeningPosition;
  currentQuote?: {
    bidEur: string;
    source: 'kraken-ticker';
    pairCode: string;
    retrievedAt: string;
  };
  expectedExitFeeRate?: string;
}

export interface PositionPnl {
  portfolio: PortfolioKind;
  assetCode: string;
  historyComplete: boolean;
  dataComplete: boolean;
  quantity: string;
  costBasisStatus: CalculationStatus;
  averageCostGrossEur: string | null;
  averageCostNetEur: string | null;
  realizedGrossEur: string | null;
  realizedNetEur: string | null;
  realizedGrossPercent: string | null;
  realizedNetPercent: string | null;
  realizedStatus: CalculationStatus;
  unrealizedGrossEur: string | null;
  unrealizedNetEur: string | null;
  unrealizedGrossPercent: string | null;
  unrealizedNetPercent: string | null;
  unrealizedGrossStatus: CalculationStatus;
  unrealizedNetStatus: CalculationStatus;
  currentQuote?: PositionPnlInput['currentQuote'];
  executionSource: 'kraken-trades' | 'paper-transactions';
  executionReferences: Array<{
    id: string;
    source: PortfolioExecution['source'];
    executedAt: number;
  }>;
  openingPositionSource?: string;
  conversionObservations: Array<{
    executionId: string;
    source: string;
    observedAt: string;
    retrievedAt: string;
    pairCode?: string;
  }>;
  issues: PortfolioIssue[];
}

function normalizeAsset(assetCode: string, assets: readonly KrakenAsset[]): string {
  return (resolveKrakenAsset(assets, assetCode)?.assetCode ?? assetCode).toUpperCase();
}

function hasDirectEurQuote(input: PositionPnlInput): boolean {
  if (input.currentQuote === undefined) {
    return false;
  }
  const pair = resolveKrakenPair(input.pairs, input.currentQuote.pairCode);
  return (
    pair !== undefined &&
    pair.status === 'online' &&
    normalizeAsset(pair.baseAssetCode, input.assets) === normalizeAsset(input.assetCode, input.assets) &&
    normalizeAsset(pair.quoteAssetCode, input.assets) === normalizeAsset('EUR', input.assets)
  );
}

export function normalizeKrakenTrades(
  trades: readonly KrakenTrade[],
  pairs: readonly KrakenAssetPair[],
  assets: readonly KrakenAsset[],
  eurPerQuoteByTradeId: Readonly<Record<string, HistoricalEurConversion>> = {},
  historyComplete = true,
): KrakenTradeNormalization {
  const issues: PortfolioIssue[] = [];
  const executions: PortfolioExecution[] = [];
  const euroCode = normalizeAsset('EUR', assets);
  let complete = true;

  for (const trade of trades) {
    const pair = resolveKrakenPair(pairs, trade.pairCode);
    if (pair === undefined) {
      complete = false;
      issues.push({
        code: 'trade_pair_missing',
        message: `Trade ${trade.tradeId} cannot be mapped to an asset pair.`,
      });
      continue;
    }

    const quoteAsset = normalizeAsset(pair.quoteAssetCode, assets);
    const suppliedConversion =
      quoteAsset === euroCode ? undefined : eurPerQuoteByTradeId[trade.tradeId];
    const conversionPair =
      suppliedConversion === undefined
        ? undefined
        : resolveKrakenPair(pairs, suppliedConversion.pairCode);
    const observedAt =
      suppliedConversion === undefined ? Number.NaN : Date.parse(suppliedConversion.observedAt);
    const retrievedAt =
      suppliedConversion === undefined ? Number.NaN : Date.parse(suppliedConversion.retrievedAt);
    const conversion =
      suppliedConversion !== undefined &&
      conversionPair !== undefined &&
      normalizeAsset(conversionPair.baseAssetCode, assets) === quoteAsset &&
      normalizeAsset(conversionPair.quoteAssetCode, assets) === euroCode &&
      Number.isFinite(observedAt) &&
      Number.isFinite(retrievedAt) &&
      retrievedAt >= observedAt &&
      Math.abs(observedAt - trade.time * 1000) <= 43_200_000
        ? suppliedConversion
        : undefined;
    const parsedRate =
      conversion === undefined
        ? null
        : parseDecimal(conversion.rate, `trade.${trade.tradeId}.eurPerQuote`);
    if (parsedRate !== null && !parsedRate.isPositive()) {
      throw new TypeError(`Trade ${trade.tradeId} EUR conversion rate must be positive.`);
    }
    const eurPerQuote =
      quoteAsset === euroCode
        ? new PortfolioDecimal(1)
        : parsedRate;

    executions.push({
      id: trade.tradeId,
      portfolio: 'kraken',
      source: 'kraken-trades',
      assetCode: normalizeAsset(pair.baseAssetCode, assets),
      side: trade.side,
      quantity: trade.volume,
      grossValueEur:
        eurPerQuote === null
          ? null
          : parseDecimal(
              trade.cost,
              `trade.${trade.tradeId}.cost`,
            )
              .times(eurPerQuote)
              .toString(),
      feeEur:
        eurPerQuote === null
          ? null
          : parseDecimal(trade.fee, `trade.${trade.tradeId}.fee`)
              .times(eurPerQuote)
              .toString(),
      executedAt: trade.time,
      quality: quoteAsset === euroCode ? 'exact' : 'estimated',
      ...(conversion === undefined
        ? quoteAsset === euroCode
          ? {
              quoteConversion: {
                source: 'Kraken trade quote EUR',
                observedAt: new Date(trade.time * 1000).toISOString(),
                retrievedAt: new Date(trade.time * 1000).toISOString(),
              },
            }
          : {}
        : {
            quoteConversion: {
              source: `${conversion.source}:${conversion.pairCode}`,
              observedAt: conversion.observedAt,
              retrievedAt: conversion.retrievedAt,
              pairCode: conversion.pairCode,
            },
          }),
    });

    if (eurPerQuote === null) {
      complete = false;
      issues.push({
        code: 'trade_eur_conversion_missing',
        message: `Trade ${trade.tradeId} has no EUR conversion rate at execution time.`,
      });
    }
  }

  return { executions, historyComplete, dataComplete: complete, issues };
}

function unavailableResult(input: PositionPnlInput, issues: PortfolioIssue[]): PositionPnl {
  const assetCode = normalizeAsset(input.assetCode, input.assets);
  const executions = input.executions.filter(
    (execution) => normalizeAsset(execution.assetCode, input.assets) === assetCode,
  );
  return {
    portfolio: input.portfolio,
    assetCode: input.assetCode,
    historyComplete: input.historyComplete,
    dataComplete: input.dataComplete,
    quantity: input.currentQuantity,
    averageCostGrossEur: null,
    averageCostNetEur: null,
    costBasisStatus: 'unavailable',
    realizedGrossEur: null,
    realizedNetEur: null,
    realizedGrossPercent: null,
    realizedNetPercent: null,
    realizedStatus: 'unavailable',
    unrealizedGrossEur: null,
    unrealizedNetEur: null,
    unrealizedGrossPercent: null,
    unrealizedNetPercent: null,
    unrealizedGrossStatus: 'unavailable',
    unrealizedNetStatus: 'unavailable',
    ...(!hasDirectEurQuote(input) ? {} : { currentQuote: input.currentQuote }),
    executionSource: input.portfolio === 'kraken' ? 'kraken-trades' : 'paper-transactions',
    executionReferences: executions.map((execution) => ({
      id: execution.id,
      source: execution.source,
      executedAt: execution.executedAt,
    })),
    ...(input.openingPosition === undefined
      ? {}
      : { openingPositionSource: input.openingPosition.source }),
    conversionObservations: executions.flatMap((execution) =>
      execution.portfolio !== input.portfolio || execution.quoteConversion === undefined
        ? []
        : [{
            executionId: execution.id,
            source: execution.quoteConversion.source,
            observedAt: execution.quoteConversion.observedAt,
            retrievedAt: execution.quoteConversion.retrievedAt,
            ...(execution.quoteConversion.pairCode === undefined
              ? {}
              : { pairCode: execution.quoteConversion.pairCode }),
          }],
    ),
    issues,
  };
}

export function calculatePositionPnl(input: PositionPnlInput): PositionPnl {
  const issues = [...(input.historyIssues ?? [])];
  const expectedSource =
    input.portfolio === 'kraken' ? 'kraken-trades' : 'paper-transactions';
  if (
    input.executions.some(
      (execution) =>
        execution.portfolio !== input.portfolio || execution.source !== expectedSource,
    )
  ) {
    throw new TypeError('Executions from Kraken and Paper portfolios cannot be combined.');
  }

  if (
    !input.historyComplete ||
    !input.dataComplete ||
    (input.historyIssues?.length ?? 0) > 0
  ) {
    issues.push({
      code: input.historyComplete ? 'trade_data_incomplete' : 'trade_history_incomplete',
      message: input.historyComplete
        ? 'Trade records or EUR conversion data are incomplete; cost basis and PnL are unavailable.'
        : 'Trade history is incomplete; cost basis and PnL are unavailable.',
    });
    return unavailableResult(input, issues);
  }

  let quantity = ZERO;
  let grossBasis = ZERO;
  let netBasis = ZERO;
  if (input.openingPosition !== undefined) {
    quantity = parseDecimal(input.openingPosition.quantity, 'openingPosition.quantity');
    grossBasis = parseDecimal(input.openingPosition.grossCostEur, 'openingPosition.grossCostEur');
    netBasis = parseDecimal(input.openingPosition.netCostEur, 'openingPosition.netCostEur');
    if (
      !quantity.isPositive() ||
      !grossBasis.isPositive() ||
      !netBasis.isPositive() ||
      input.openingPosition.source.trim() === ''
    ) {
      throw new TypeError('Opening position must have positive verified costs and a source.');
    }
  }

  let realizedGross = ZERO;
  let realizedNet = ZERO;
  let realizedGrossBasis = ZERO;
  let realizedNetBasis = ZERO;
  const executions = input.executions
    .filter(
      (execution) =>
        normalizeAsset(execution.assetCode, input.assets) ===
        normalizeAsset(input.assetCode, input.assets),
    )
    .slice()
    .sort((left, right) => left.executedAt - right.executedAt || left.id.localeCompare(right.id));

  for (const execution of executions) {
    if (execution.grossValueEur === null || execution.feeEur === null) {
      issues.push({
        code: 'execution_eur_value_missing',
        message: `Execution ${execution.id} has no complete EUR value and fee.`,
      });
      return unavailableResult(input, issues);
    }
    const tradedQuantity = parseDecimal(execution.quantity, `execution.${execution.id}.quantity`);
    const grossValue = parseDecimal(
      execution.grossValueEur,
      `execution.${execution.id}.grossValueEur`,
    );
    const fee = parseDecimal(execution.feeEur, `execution.${execution.id}.feeEur`);
    if (!tradedQuantity.isPositive() || grossValue.isNegative() || fee.isNegative()) {
      throw new TypeError(`Execution ${execution.id} contains an invalid amount.`);
    }

    if (execution.side === 'buy') {
      quantity = quantity.plus(tradedQuantity);
      grossBasis = grossBasis.plus(grossValue);
      netBasis = netBasis.plus(grossValue).plus(fee);
      continue;
    }

    if (quantity.lessThan(tradedQuantity) || !quantity.isPositive()) {
      issues.push({
        code: 'sale_exceeds_verified_position',
        message: `Execution ${execution.id} exceeds the verified cost-basis quantity.`,
      });
      return unavailableResult(input, issues);
    }

    const grossCost = grossBasis.dividedBy(quantity).times(tradedQuantity);
    const netCost = netBasis.dividedBy(quantity).times(tradedQuantity);
    realizedGross = realizedGross.plus(grossValue).minus(grossCost);
    realizedNet = realizedNet.plus(grossValue).minus(fee).minus(netCost);
    realizedGrossBasis = realizedGrossBasis.plus(grossCost);
    realizedNetBasis = realizedNetBasis.plus(netCost);
    quantity = quantity.minus(tradedQuantity);
    grossBasis = grossBasis.minus(grossCost);
    netBasis = netBasis.minus(netCost);
  }

  const currentQuantity = parseDecimal(input.currentQuantity, 'currentQuantity');
  if (currentQuantity.isNegative()) {
    throw new TypeError('Current position quantity cannot be negative.');
  }
  if (!quantity.equals(currentQuantity)) {
    issues.push({
      code: 'position_quantity_mismatch',
      message: 'Verified executions do not reconcile with the current total balance.',
    });
    return unavailableResult(input, issues);
  }

  const realizedGrossPercent =
    realizedGrossBasis.isZero()
      ? null
      : formatDecimal(realizedGross.dividedBy(realizedGrossBasis).times(ONE_HUNDRED), 4);
  const realizedNetPercent =
    realizedNetBasis.isZero()
      ? null
      : formatDecimal(realizedNet.dividedBy(realizedNetBasis).times(ONE_HUNDRED), 4);
  const estimatedBasis =
    input.portfolio === 'paper' ||
    input.openingPosition !== undefined ||
    executions.some((execution) => execution.quality === 'estimated');
  const costBasisStatus: CalculationStatus = estimatedBasis ? 'estimated' : 'exact';
  const realizedStatus: CalculationStatus = estimatedBasis ? 'estimated' : 'exact';
  let unrealizedGross: InstanceType<typeof PortfolioDecimal> | null = null;
  let unrealizedNet: InstanceType<typeof PortfolioDecimal> | null = null;
  let unrealizedGrossPercent: string | null = null;
  let unrealizedNetPercent: string | null = null;
  let unrealizedGrossStatus: CalculationStatus = quantity.isZero() ? 'exact' : 'unavailable';
  let unrealizedNetStatus: CalculationStatus = quantity.isZero() ? 'exact' : 'unavailable';
  if (quantity.isZero()) {
    unrealizedGross = ZERO;
    unrealizedNet = ZERO;
  }

  if (quantity.isPositive()) {
    const currentQuote = input.currentQuote;
    if (currentQuote === undefined || !hasDirectEurQuote(input)) {
      issues.push({
        code: 'current_direct_eur_quote_missing',
        message: 'Unrealized PnL requires an online, direct-EUR ticker for this asset.',
      });
    } else {
      const currentBid = parseDecimal(currentQuote.bidEur, 'currentQuote.bidEur');
      if (!currentBid.isPositive()) {
        throw new TypeError('Current direct-EUR bid price must be positive.');
      }
      const marketValue = quantity.times(currentBid);
      unrealizedGross = marketValue.minus(grossBasis);
      unrealizedGrossStatus = 'estimated';
      unrealizedGrossPercent =
        grossBasis.isZero()
          ? null
          : formatDecimal(unrealizedGross.dividedBy(grossBasis).times(ONE_HUNDRED), 4);

      if (input.expectedExitFeeRate === undefined) {
        issues.push({
          code: 'exit_fee_rate_missing',
          message: 'Net unrealized PnL excludes unknown future selling fees and is unavailable.',
        });
      } else {
        const exitFeeRate = parseDecimal(input.expectedExitFeeRate, 'expectedExitFeeRate');
        if (exitFeeRate.isNegative() || exitFeeRate.greaterThan(1)) {
          throw new TypeError('Expected exit fee rate must be between zero and one.');
        }
        unrealizedNet = marketValue
          .minus(netBasis)
          .minus(marketValue.times(exitFeeRate));
        unrealizedNetStatus = 'estimated';
        unrealizedNetPercent =
          netBasis.isZero()
            ? null
            : formatDecimal(unrealizedNet.dividedBy(netBasis).times(ONE_HUNDRED), 4);
      }
    }
  }

  return {
    portfolio: input.portfolio,
    assetCode: input.assetCode,
    historyComplete: true,
    dataComplete: true,
    quantity: quantity.toString(),
    costBasisStatus,
    averageCostGrossEur: quantity.isZero()
      ? null
      : grossBasis.dividedBy(quantity).toString(),
    averageCostNetEur: quantity.isZero()
      ? null
      : netBasis.dividedBy(quantity).toString(),
    realizedGrossEur: formatDecimal(realizedGross, 2),
    realizedNetEur: formatDecimal(realizedNet, 2),
    realizedGrossPercent,
    realizedNetPercent,
    realizedStatus,
    unrealizedGrossEur: unrealizedGross === null ? null : formatDecimal(unrealizedGross, 2),
    unrealizedNetEur: unrealizedNet === null ? null : formatDecimal(unrealizedNet, 2),
    unrealizedGrossPercent,
    unrealizedNetPercent,
    unrealizedGrossStatus,
    unrealizedNetStatus,
    ...(!hasDirectEurQuote(input) ? {} : { currentQuote: input.currentQuote }),
    executionSource: input.portfolio === 'kraken' ? 'kraken-trades' : 'paper-transactions',
    executionReferences: executions.map((execution) => ({
      id: execution.id,
      source: execution.source,
      executedAt: execution.executedAt,
    })),
    ...(input.openingPosition === undefined
      ? {}
      : { openingPositionSource: input.openingPosition.source }),
    conversionObservations: executions.flatMap((execution) =>
      execution.quoteConversion === undefined
        ? []
        : [{
            executionId: execution.id,
            source: execution.quoteConversion.source,
            observedAt: execution.quoteConversion.observedAt,
            retrievedAt: execution.quoteConversion.retrievedAt,
            ...(execution.quoteConversion.pairCode === undefined
              ? {}
              : { pairCode: execution.quoteConversion.pairCode }),
          }],
    ),
    issues,
  };
}
