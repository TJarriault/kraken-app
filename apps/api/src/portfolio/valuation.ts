import { PortfolioDecimal, formatDecimal, parseDecimal } from './decimal.ts';
import type {
  BalanceCalculationInput,
  CalculationStatus,
  PortfolioBalance,
  PortfolioIssue,
  PortfolioValuation,
  PortfolioValuationLine,
  ValuationInput,
} from './types.ts';
import { resolveKrakenAsset, resolveKrakenPair } from '../kraken/rest-client.ts';

const ZERO = new PortfolioDecimal(0);

function assetKey(assetCode: string, input: BalanceCalculationInput): string {
  const asset = resolveKrakenAsset(input.assets, assetCode);
  return (asset?.assetCode ?? assetCode).toUpperCase();
}

export function calculateAvailableBalances(
  input: BalanceCalculationInput,
): PortfolioBalance[] {
  if (
    input.balances.some((balance) => balance.portfolio !== input.portfolio) ||
    input.openOrders.some((order) => order.portfolio !== input.portfolio)
  ) {
    throw new TypeError('Balances and orders from Kraken and Paper cannot be combined.');
  }

  const totals = new Map<string, InstanceType<typeof PortfolioDecimal>>();
  const reservations = new Map<string, InstanceType<typeof PortfolioDecimal>>();
  const estimatedReservations = new Set<string>();
  const unavailableReservations = new Set<string>();
  const orderIssues = new Map<string, PortfolioIssue[]>();
  let hasUnresolvedOrder = false;

  for (const balance of input.balances) {
    const key = assetKey(balance.assetCode, input);
    const amount = parseDecimal(balance.amount, `balance.${balance.assetCode}`);
    if (amount.isNegative()) {
      throw new TypeError(`Balance ${balance.assetCode} cannot be negative in a Spot portfolio.`);
    }
    totals.set(key, (totals.get(key) ?? ZERO).plus(amount));
  }

  for (const order of input.openOrders) {
    const pair = resolveKrakenPair(input.pairs, order.pairCode);
    if (pair === undefined) {
      hasUnresolvedOrder = true;
      continue;
    }

    const volume = parseDecimal(order.volume, `order.${order.transactionId}.volume`);
    const executed = parseDecimal(
      order.volumeExecuted,
      `order.${order.transactionId}.volumeExecuted`,
    );
    if (volume.isNegative() || executed.isNegative()) {
      throw new TypeError(`Open order ${order.transactionId} contains a negative volume.`);
    }
    const remaining = volume.minus(executed);
    if (remaining.isNegative()) {
      hasUnresolvedOrder = true;
      continue;
    }
    if (remaining.isZero()) {
      continue;
    }

    const reservedAsset =
      order.side === 'sell' ? pair.baseAssetCode : pair.quoteAssetCode;
    const key = assetKey(reservedAsset, input);
    let amount = remaining;
    if (order.side === 'buy') {
      const price = parseDecimal(order.price, `order.${order.transactionId}.price`);
      if (order.orderType !== 'limit' || !price.isPositive()) {
        unavailableReservations.add(key);
        orderIssues.set(key, [
          ...(orderIssues.get(key) ?? []),
          {
            code: 'unpriced_open_buy',
            message: 'Reservation unavailable: open buy order has no usable limit price.',
          },
        ]);
        continue;
      }
      amount = remaining.times(price);
      estimatedReservations.add(key);
      orderIssues.set(key, [
        ...(orderIssues.get(key) ?? []),
        {
          code: 'buy_fee_reserve_unknown',
          message: 'Estimated reservation excludes fees because the applicable fee rate is unknown.',
        },
      ]);
    }

    reservations.set(key, (reservations.get(key) ?? ZERO).plus(amount));
  }

  const assetCodes = new Set([...totals.keys(), ...reservations.keys()]);
  return [...assetCodes].sort().map((assetCode): PortfolioBalance => {
    const total = totals.get(assetCode);
    const reserved = reservations.get(assetCode) ?? ZERO;
    const metadata = resolveKrakenAsset(input.assets, assetCode);
    const amountPlaces =
      metadata?.amountDecimals ??
      Math.max(8, total?.decimalPlaces() ?? 0, reserved.decimalPlaces());
    const issues = [...(orderIssues.get(assetCode) ?? [])];
    let available: InstanceType<typeof PortfolioDecimal> | null = null;
    let availabilityStatus: CalculationStatus = 'exact';

    if (total === undefined) {
      issues.push({
        code: 'balance_missing',
        message: 'Balance is missing for an asset reserved by an open order.',
      });
    } else if (hasUnresolvedOrder) {
      issues.push({
        code: 'open_order_unresolved',
        message: 'An open order could not be mapped; available balances cannot be confirmed.',
      });
    } else if (unavailableReservations.has(assetCode)) {
      available = null;
    } else if (reserved.greaterThan(total)) {
      issues.push({
        code: 'reservation_exceeds_balance',
        message: 'Open-order reservation exceeds the reported total balance.',
      });
    } else {
      available = total.minus(reserved);
      if (estimatedReservations.has(assetCode) || issues.length > 0) {
        availabilityStatus = 'estimated';
      }
    }

    return {
      portfolio: input.portfolio,
      assetCode,
      total: total?.toString() ?? null,
      reserved: formatDecimal(reserved, amountPlaces, PortfolioDecimal.ROUND_CEIL),
      available:
        available === null
          ? null
          : formatDecimal(available, amountPlaces, PortfolioDecimal.ROUND_FLOOR),
      availabilityStatus: available === null ? 'unavailable' : availabilityStatus,
      issues,
    };
  });
}

export function valuePortfolio(input: ValuationInput): PortfolioValuation {
  const balances = calculateAvailableBalances(input);
  const euroCode = assetKey('EUR', input);
  const normalizedPairs = input.pairs.map((pair) => ({
    pair,
    base: assetKey(pair.baseAssetCode, input),
    quote: assetKey(pair.quoteAssetCode, input),
  }));
  const normalizedTickers = input.tickers.flatMap((ticker) => {
    const pair = resolveKrakenPair(input.pairs, ticker.pairCode);
    return pair === undefined ? [] : [{ pairCode: pair.pairCode, ticker }];
  });
  const issues: PortfolioIssue[] = [];
  let knownValue = ZERO;
  let complete = true;

  const lines = balances.map((balance): PortfolioValuationLine => {
    const lineIssues = [...balance.issues];
    const total = balance.total === null ? null : parseDecimal(balance.total, 'balance.total');
    const reserved = parseDecimal(balance.reserved, 'balance.reserved');
    const available =
      balance.available === null ? null : parseDecimal(balance.available, 'balance.available');

    if (total === null) {
      complete = false;
      lineIssues.push({
        code: 'total_balance_missing',
        message: 'Cannot value an asset without its total balance.',
      });
      issues.push(...lineIssues);
      return {
        ...balance,
        totalEur: null,
        reservedEur: null,
        availableEur: null,
        valuationStatus: 'unavailable',
      };
    }

    if (total.isZero()) {
      issues.push(...lineIssues);
      const balanceSnapshot = input.balances.find(
        (item) => assetKey(item.assetCode, input) === balance.assetCode,
      );
      return {
        ...balance,
        totalEur: '0.00',
        reservedEur: '0.00',
        availableEur: available === null ? null : '0.00',
        valuationStatus: 'exact',
        valuationSource: 'kraken-balance',
        ...(balanceSnapshot === undefined
          ? {}
          : { retrievedAt: balanceSnapshot.retrievedAt.toISOString() }),
      };
    }

    let rate: InstanceType<typeof PortfolioDecimal> | null = null;
    let source: PortfolioValuationLine['valuationSource'];
    let retrievedAt: string | undefined;
    let valuationStatus: CalculationStatus = 'estimated';

    if (balance.assetCode === euroCode) {
      rate = new PortfolioDecimal(1);
      source = 'kraken-balance';
      retrievedAt = input.balances.find(
        (item) => assetKey(item.assetCode, input) === balance.assetCode,
      )?.retrievedAt.toISOString();
      valuationStatus = 'exact';
    } else {
      const directPair = normalizedPairs.find(
        ({ base, quote }) => base === balance.assetCode && quote === euroCode,
      );
      const ticker = directPair === undefined
        ? undefined
        : normalizedTickers.find((item) => item.pairCode === directPair.pair.pairCode)?.ticker;
      if (directPair !== undefined && ticker !== undefined) {
        rate = parseDecimal(ticker.bidPrice, `ticker.${ticker.pairCode}.bidPrice`);
        if (!rate.isPositive() || directPair.pair.status !== 'online') {
          rate = null;
          complete = false;
          lineIssues.push({
            code: 'eur_market_unavailable',
            message: 'Direct EUR pair is not online or its bid price is not positive.',
          });
        } else {
          source = 'kraken-ticker';
          retrievedAt = ticker.retrievedAt.toISOString();
        }
      } else {
        complete = false;
        lineIssues.push({
          code: directPair === undefined ? 'eur_pair_missing' : 'eur_ticker_missing',
          message:
            directPair === undefined
              ? 'No direct EUR pair is available; conversion is intentionally unavailable.'
              : 'No current ticker is available for the direct EUR pair.',
        });
      }
    }

    if (rate === null) {
      issues.push(...lineIssues);
      return {
        ...balance,
        totalEur: null,
        reservedEur: null,
        availableEur: null,
        valuationStatus: 'unavailable',
        issues: lineIssues,
      };
    }

    const totalEur = total.times(rate);
    const reservedEur = reserved.times(rate);
    const availableEur = available?.times(rate) ?? null;
    knownValue = knownValue.plus(totalEur);
    issues.push(...lineIssues);
    return {
      ...balance,
      totalEur: formatDecimal(totalEur, 2),
      reservedEur: formatDecimal(reservedEur, 2),
      availableEur: availableEur === null ? null : formatDecimal(availableEur, 2),
      valuationStatus,
      ...(source === undefined ? {} : { valuationSource: source }),
      ...(retrievedAt === undefined ? {} : { retrievedAt }),
      issues: lineIssues,
    };
  });

  return {
    portfolio: input.portfolio,
    lines,
    knownValueEur: formatDecimal(knownValue, 2),
    totalValueEur: complete ? formatDecimal(knownValue, 2) : null,
    status: complete ? 'complete' : 'partial',
    issues,
  };
}
