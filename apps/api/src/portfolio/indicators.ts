import { PortfolioDecimal, formatDecimal, parseDecimal } from './decimal.ts';
import type { KrakenOhlcCandle, KrakenTicker } from '../kraken/types.ts';

const ZERO = new PortfolioDecimal(0);
const ONE_HUNDRED = new PortfolioDecimal(100);
const DAILY_INTERVAL_MINUTES = 1440;

export interface IndicatorValue {
  value: string | null;
  reason?: string;
}

export interface TechnicalIndicators {
  sma20: IndicatorValue;
  sma50: IndicatorValue;
  rsi14: IndicatorValue;
  change24hPercent: IndicatorValue;
  change7dPercent: IndicatorValue;
  change30dPercent: IndicatorValue;
  intervalMinutes: number;
  source: 'kraken';
  asOf: string | null;
  tickerRetrievedAt?: string;
}

export interface TechnicalIndicatorsInput {
  candles: readonly KrakenOhlcCandle[];
  intervalMinutes: number;
  ticker?: KrakenTicker;
}

function unavailable(reason: string): IndicatorValue {
  return { value: null, reason };
}

function average(values: readonly InstanceType<typeof PortfolioDecimal>[]) {
  return values.reduce((sum, value) => sum.plus(value), ZERO).dividedBy(values.length);
}

function hasDailyCadence(candles: readonly KrakenOhlcCandle[]): boolean {
  for (let index = 1; index < candles.length; index += 1) {
    const previous = candles[index - 1];
    const current = candles[index];
    if (previous === undefined || current === undefined) {
      return false;
    }
    const gapSeconds = current.time - previous.time;
    if (gapSeconds < 43_200 || gapSeconds > 129_600) {
      return false;
    }
  }
  return true;
}

function movingAverage(
  candles: readonly KrakenOhlcCandle[],
  closes: readonly InstanceType<typeof PortfolioDecimal>[],
  window: number,
): IndicatorValue {
  if (closes.length < window) {
    return unavailable(`At least ${window} committed daily candles are required.`);
  }
  const recent = candles.slice(-window);
  if (!hasDailyCadence(recent)) {
    return unavailable(`The last ${window} daily candles contain a data gap.`);
  }
  return {
    value: formatDecimal(average(closes.slice(-window)), 8),
  };
}

function relativeStrengthIndex(
  candles: readonly KrakenOhlcCandle[],
  closes: readonly InstanceType<typeof PortfolioDecimal>[],
): IndicatorValue {
  const period = 14;
  if (closes.length < period + 1) {
    return unavailable('At least 15 committed daily candles are required for RSI 14.');
  }
  if (!hasDailyCadence(candles)) {
    return unavailable('Daily candles contain a data gap; RSI 14 is unavailable.');
  }

  const changes: InstanceType<typeof PortfolioDecimal>[] = [];
  for (let index = 1; index < closes.length; index += 1) {
    const previous = closes[index - 1];
    const current = closes[index];
    if (previous === undefined || current === undefined) {
      return unavailable('RSI 14 has an incomplete close-price sequence.');
    }
    changes.push(current.minus(previous));
  }
  let averageGain = average(changes.slice(0, period).map((change) => maxDecimal(change, ZERO)));
  let averageLoss = average(changes.slice(0, period).map((change) => maxDecimal(change.negated(), ZERO)));

  for (const change of changes.slice(period)) {
    const gain = maxDecimal(change, ZERO);
    const loss = maxDecimal(change.negated(), ZERO);
    averageGain = averageGain.times(period - 1).plus(gain).dividedBy(period);
    averageLoss = averageLoss.times(period - 1).plus(loss).dividedBy(period);
  }

  if (averageGain.isZero() && averageLoss.isZero()) {
    return { value: '50.0000' };
  }
  if (averageLoss.isZero()) {
    return { value: '100.0000' };
  }
  const relativeStrength = averageGain.dividedBy(averageLoss);
  const value = ONE_HUNDRED.minus(ONE_HUNDRED.dividedBy(new PortfolioDecimal(1).plus(relativeStrength)));
  return { value: formatDecimal(value, 4) };
}

function maxDecimal(
  left: InstanceType<typeof PortfolioDecimal>,
  right: InstanceType<typeof PortfolioDecimal>,
) {
  return left.greaterThan(right) ? left : right;
}

function priceChange(current: string, baseline: string, field: string): IndicatorValue {
  const currentPrice = parseDecimal(current, `${field}.current`);
  const baselinePrice = parseDecimal(baseline, `${field}.baseline`);
  if (!currentPrice.isPositive() || !baselinePrice.isPositive()) {
    return unavailable(`${field} prices must be positive.`);
  }
  return {
    value: formatDecimal(
      currentPrice.minus(baselinePrice).dividedBy(baselinePrice).times(ONE_HUNDRED),
      4,
    ),
  };
}

function changeFromDailyCandles(
  candles: readonly KrakenOhlcCandle[],
  days: number,
): IndicatorValue {
  if (candles.length < 2) {
    return unavailable(`Insufficient committed candles for a ${days}-day change.`);
  }
  const latest = candles.at(-1);
  if (latest === undefined) {
    return unavailable(`Insufficient committed candles for a ${days}-day change.`);
  }
  const targetTime = latest.time - days * 86_400;
  const baseline = [...candles].reverse().find((candle) => candle.time <= targetTime);
  if (baseline === undefined || targetTime - baseline.time > 43_200) {
    return unavailable(`A committed daily candle near the ${days}-day baseline is missing.`);
  }
  return priceChange(latest.close, baseline.close, `${days}d`);
}

export function calculateTechnicalIndicators(
  input: TechnicalIndicatorsInput,
): TechnicalIndicators {
  const committed = input.candles
    .filter((candle) => candle.committed)
    .slice()
    .sort((left, right) => left.time - right.time);
  const closes = committed.map((candle, index) =>
    parseDecimal(candle.close, `candles[${index}].close`),
  );
  if (closes.some((close) => !close.isPositive())) {
    throw new TypeError('Committed candle close prices must be positive.');
  }
  const latest = committed.at(-1);
  const asOf = latest === undefined ? null : new Date(latest.time * 1000).toISOString();

  const change24h =
    input.ticker === undefined
      ? unavailable('A Kraken ticker is required for the 24-hour change.')
      : priceChange(input.ticker.lastPrice, input.ticker.open, '24h');

  const dailyHistoryAvailable = input.intervalMinutes === DAILY_INTERVAL_MINUTES;
  const resolutionIssue = 'SMA, RSI, and 7-/30-day changes require committed daily candles.';

  return {
    sma20: dailyHistoryAvailable
      ? movingAverage(committed, closes, 20)
      : unavailable(resolutionIssue),
    sma50: dailyHistoryAvailable
      ? movingAverage(committed, closes, 50)
      : unavailable(resolutionIssue),
    rsi14: dailyHistoryAvailable
      ? relativeStrengthIndex(committed, closes)
      : unavailable(resolutionIssue),
    change24hPercent: change24h,
    change7dPercent: dailyHistoryAvailable
      ? changeFromDailyCandles(committed, 7)
      : unavailable(resolutionIssue),
    change30dPercent: dailyHistoryAvailable
      ? changeFromDailyCandles(committed, 30)
      : unavailable(resolutionIssue),
    intervalMinutes: input.intervalMinutes,
    source: 'kraken',
    asOf,
    ...(input.ticker === undefined
      ? {}
      : { tickerRetrievedAt: input.ticker.retrievedAt.toISOString() }),
  };
}
