import { describe, expect, it } from 'vitest';
import type {
  KrakenAsset,
  KrakenAssetPair,
  KrakenOhlcCandle,
  KrakenTicker,
  KrakenTrade,
} from '../../src/kraken/types.js';
import {
  calculateTechnicalIndicators,
} from '../../src/portfolio/indicators.js';
import {
  calculatePositionPnl as runPositionPnl,
  normalizeKrakenTrades,
} from '../../src/portfolio/pnl.js';
import {
  calculateAvailableBalances,
  valuePortfolio,
} from '../../src/portfolio/valuation.js';
import type {
  PortfolioExecution,
  PositionPnlInput,
} from '../../src/portfolio/pnl.js';

const retrievedAt = new Date('2026-12-30T12:00:00.000Z');

const assets: KrakenAsset[] = [
  {
    assetCode: 'XXBT',
    altName: 'XBT',
    assetClass: 'currency',
    amountDecimals: 10,
    displayDecimals: 5,
    source: 'kraken',
    retrievedAt,
  },
  {
    assetCode: 'XETH',
    altName: 'ETH',
    assetClass: 'currency',
    amountDecimals: 10,
    displayDecimals: 5,
    source: 'kraken',
    retrievedAt,
  },
  {
    assetCode: 'ZEUR',
    altName: 'EUR',
    assetClass: 'currency',
    amountDecimals: 4,
    displayDecimals: 2,
    source: 'kraken',
    retrievedAt,
  },
  {
    assetCode: 'ZUSD',
    altName: 'USD',
    assetClass: 'currency',
    amountDecimals: 4,
    displayDecimals: 2,
    source: 'kraken',
    retrievedAt,
  },
];

const btcEurPair: KrakenAssetPair = {
  pairCode: 'XXBTZEUR',
  altName: 'XBTEUR',
  wsName: 'XBT/EUR',
  baseAssetCode: 'XXBT',
  quoteAssetCode: 'ZEUR',
  priceDecimals: 1,
  volumeDecimals: 8,
  orderMinimum: '0.0001',
  status: 'online',
  source: 'kraken',
  retrievedAt,
};

const ticker: KrakenTicker = {
  pairCode: 'XXBTZEUR',
  askPrice: '30001.00',
  bidPrice: '30000.00',
  lastPrice: '30000.50',
  volume24h: '10',
  low24h: '29000',
  high24h: '31000',
  open: '29500',
  source: 'kraken',
  retrievedAt,
};

function dailyCandles(count: number): KrakenOhlcCandle[] {
  const start = 1_800_000_000;
  return Array.from({ length: count }, (_, index) => ({
    time: start + index * 86_400,
    open: String(index + 1),
    high: String(index + 1),
    low: String(index + 1),
    close: String(index + 1),
    vwap: String(index + 1),
    volume: '1',
    tradeCount: 1,
    committed: true,
  }));
}

function execution(
  id: string,
  side: 'buy' | 'sell',
  quantity: string,
  grossValueEur: string,
  feeEur: string,
  executedAt: number,
  portfolio: 'kraken' | 'paper' = 'kraken',
): PortfolioExecution {
  return {
    id,
    portfolio,
    source: portfolio === 'kraken' ? 'kraken-trades' : 'paper-transactions',
    assetCode: 'XXBT',
    side,
    quantity,
    grossValueEur,
    feeEur,
    executedAt,
    quality: portfolio === 'kraken' ? 'exact' : 'estimated',
  };
}

function calculatePositionPnl(
  input: Omit<PositionPnlInput, 'pairs' | 'assets' | 'dataComplete'> & {
    dataComplete?: boolean;
  },
) {
  return runPositionPnl({
    ...input,
    dataComplete: input.dataComplete ?? true,
    pairs: [btcEurPair],
    assets,
  });
}

describe('portfolio calculations', () => {
  it('subtracts unfilled open-order reservations from totals and marks unknown fee reserves estimated', () => {
    const balances = calculateAvailableBalances({
      portfolio: 'kraken',
      balances: [
        { portfolio: 'kraken', assetCode: 'XXBT', amount: '0.10000000', retrievedAt },
        { portfolio: 'kraken', assetCode: 'ZEUR', amount: '1200.00', retrievedAt },
      ],
      openOrders: [
        {
          portfolio: 'kraken',
          transactionId: 'sell-1',
          pairCode: 'XXBTZEUR',
          side: 'sell',
          orderType: 'limit',
          volume: '0.05000000',
          volumeExecuted: '0.02000000',
          price: '30000',
        },
        {
          portfolio: 'kraken',
          transactionId: 'buy-1',
          pairCode: 'XXBTZEUR',
          side: 'buy',
          orderType: 'limit',
          volume: '0.10000000',
          volumeExecuted: '0.05000000',
          price: '10000',
        },
      ],
      pairs: [btcEurPair],
      assets,
    });

    expect(balances).toMatchObject([
      { portfolio: 'kraken', assetCode: 'XXBT', total: '0.1', reserved: '0.0300000000', available: '0.0700000000' },
      {
        portfolio: 'kraken',
        assetCode: 'ZEUR',
        total: '1200',
        reserved: '500.0000',
        available: '700.0000',
        availabilityStatus: 'estimated',
        issues: [{ code: 'buy_fee_reserve_unknown' }],
      },
    ]);
  });

  it('marks valuation incomplete instead of converting an asset without a direct EUR pair', () => {
    const result = valuePortfolio({
      portfolio: 'kraken',
      balances: [
        { portfolio: 'kraken', assetCode: 'XXBT', amount: '0.1', retrievedAt },
        { portfolio: 'kraken', assetCode: 'XETH', amount: '0.5', retrievedAt },
        { portfolio: 'kraken', assetCode: 'ZEUR', amount: '50', retrievedAt },
      ],
      openOrders: [],
      pairs: [btcEurPair],
      assets,
      tickers: [ticker],
    });

    expect(result).toMatchObject({
      portfolio: 'kraken',
      status: 'partial',
      knownValueEur: '3050.00',
      totalValueEur: null,
    });
    expect(result.lines.find((line) => line.assetCode === 'XXBT')).toMatchObject({
      totalEur: '3000.00',
      valuationStatus: 'estimated',
      valuationSource: 'kraken-ticker',
    });
    expect(result.lines.find((line) => line.assetCode === 'XETH')).toMatchObject({
      totalEur: null,
      valuationStatus: 'unavailable',
      issues: [{ code: 'eur_pair_missing' }],
    });
  });

  it('does not report an available quote balance when an open buy order cannot be priced', () => {
    const [balance] = calculateAvailableBalances({
      portfolio: 'kraken',
      balances: [{ portfolio: 'kraken', assetCode: 'ZEUR', amount: '1000', retrievedAt }],
      openOrders: [
        {
          portfolio: 'kraken',
          transactionId: 'market-buy',
          pairCode: 'XXBTZEUR',
          side: 'buy',
          orderType: 'market',
          volume: '0.1',
          volumeExecuted: '0',
          price: '0',
        },
      ],
      pairs: [btcEurPair],
      assets,
    });

    expect(balance).toMatchObject({
      assetCode: 'ZEUR',
      available: null,
      availabilityStatus: 'unavailable',
      issues: [{ code: 'unpriced_open_buy' }],
    });
  });

  it('rejects balance snapshots tagged for another portfolio', () => {
    expect(() =>
      calculateAvailableBalances({
        portfolio: 'paper',
        balances: [{ portfolio: 'kraken', assetCode: 'ZEUR', amount: '10', retrievedAt }],
        openOrders: [],
        pairs: [btcEurPair],
        assets,
      }),
    ).toThrow('cannot be combined');
  });

  it('rounds buy reservations upward and available quote funds downward to the asset precision', () => {
    const [balance] = calculateAvailableBalances({
      portfolio: 'kraken',
      balances: [{ portfolio: 'kraken', assetCode: 'ZEUR', amount: '1', retrievedAt }],
      openOrders: [
        {
          portfolio: 'kraken',
          transactionId: 'small-buy',
          pairCode: 'XXBTZEUR',
          side: 'buy',
          orderType: 'limit',
          volume: '0.001',
          volumeExecuted: '0',
          price: '0.3333',
        },
      ],
      pairs: [btcEurPair],
      assets,
    });

    expect(balance).toMatchObject({
      reserved: '0.0004',
      available: '0.9996',
      availabilityStatus: 'estimated',
    });
  });

  it('calculates daily SMAs, Wilder RSI and windowed changes from committed candles only', () => {
    const candles = dailyCandles(61);
    candles[60]!.committed = false;
    const indicators = calculateTechnicalIndicators({
      intervalMinutes: 1440,
      candles,
      ticker,
    });

    expect(indicators).toMatchObject({
      sma20: { value: '50.50000000' },
      sma50: { value: '35.50000000' },
      rsi14: { value: '100.0000' },
      change24hPercent: { value: '1.6966' },
      change7dPercent: { value: '13.2075' },
      change30dPercent: { value: '100.0000' },
    });
    expect(indicators.asOf).toBe(new Date(candles[59]!.time * 1000).toISOString());
  });

  it('does not fabricate indicators when history or its resolution is insufficient', () => {
    const sparse = calculateTechnicalIndicators({
      intervalMinutes: 60,
      candles: dailyCandles(10),
    });
    expect(sparse.sma20.value).toBeNull();
    expect(sparse.rsi14.value).toBeNull();
    expect(sparse.change7dPercent.value).toBeNull();
    expect(sparse.change24hPercent.value).toBeNull();

    const withGap = dailyCandles(60);
    withGap.splice(30, 1);
    const gapped = calculateTechnicalIndicators({
      intervalMinutes: 1440,
      candles: withGap,
    });
    expect(gapped.sma50.value).toBeNull();
    expect(gapped.rsi14.value).toBeNull();
  });

  it('uses weighted average cost and includes paid fees in realized net PnL for partial executions', () => {
    const pnl = calculatePositionPnl({
      portfolio: 'kraken',
      assetCode: 'XXBT',
      currentQuantity: '0.5',
      executions: [
        execution('buy-1', 'buy', '0.6', '600', '6', 100),
        execution('buy-2', 'buy', '0.4', '400', '4', 200),
        execution('sell-1', 'sell', '0.5', '650', '6.5', 300),
      ],
      historyComplete: true,
      currentQuote: {
        bidEur: '1200',
        source: 'kraken-ticker',
        pairCode: 'XXBTZEUR',
        retrievedAt: retrievedAt.toISOString(),
      },
      expectedExitFeeRate: '0.01',
    });

    expect(pnl).toMatchObject({
      portfolio: 'kraken',
      historyComplete: true,
      quantity: '0.5',
      averageCostGrossEur: '1000',
      averageCostNetEur: '1010',
      realizedGrossEur: '150.00',
      realizedNetEur: '138.50',
      realizedGrossPercent: '30.0000',
      costBasisStatus: 'exact',
      realizedStatus: 'exact',
      unrealizedGrossEur: '100.00',
      unrealizedNetEur: '89.00',
      unrealizedGrossStatus: 'estimated',
      unrealizedNetStatus: 'estimated',
      executionSource: 'kraken-trades',
    });
  });

  it('rounds final EUR amounts half-up without rounding intermediate calculations', () => {
    const pnl = calculatePositionPnl({
      portfolio: 'kraken',
      assetCode: 'XXBT',
      currentQuantity: '0',
      executions: [
        execution('buy-rounding', 'buy', '0.01', '1.005', '0', 100),
        execution('sell-rounding', 'sell', '0.01', '1.01', '0', 200),
      ],
      historyComplete: true,
    });
    expect(pnl.realizedGrossEur).toBe('0.01');
    expect(pnl.realizedNetEur).toBe('0.01');
  });

  it('rejects a current price that is not for the asset direct-EUR pair', () => {
    const pnl = calculatePositionPnl({
      portfolio: 'kraken',
      assetCode: 'XXBT',
      currentQuantity: '0.1',
      executions: [execution('buy-1', 'buy', '0.1', '1000', '1', 100)],
      historyComplete: true,
      currentQuote: {
        bidEur: '10000',
        source: 'kraken-ticker',
        pairCode: 'NOT-A-PAIR',
        retrievedAt: retrievedAt.toISOString(),
      },
    });

    expect(pnl.unrealizedGrossEur).toBeNull();
    expect(pnl.unrealizedGrossStatus).toBe('unavailable');
    expect(pnl.currentQuote).toBeUndefined();
  });

  it('requires complete history, EUR conversions and quantity reconciliation before reporting PnL', () => {
    const incomplete = calculatePositionPnl({
      portfolio: 'kraken',
      assetCode: 'XXBT',
      currentQuantity: '0.1',
      executions: [],
      historyComplete: false,
    });
    expect(incomplete.averageCostGrossEur).toBeNull();
    expect(incomplete.realizedNetEur).toBeNull();
    expect(incomplete.unrealizedGrossEur).toBeNull();

    const usdTrade: KrakenTrade = {
      tradeId: 'trade-usd',
      orderTransactionId: 'order-usd',
      pairCode: 'XXBTZUSD',
      side: 'buy',
      orderType: 'limit',
      price: '10000',
      cost: '1000',
      fee: '1',
      volume: '0.1',
      time: 1_800_000_000,
      source: 'kraken',
      retrievedAt,
    };
    const usdPair: KrakenAssetPair = {
      ...btcEurPair,
      pairCode: 'XXBTZUSD',
      altName: 'XBTUSD',
      wsName: 'XBT/USD',
      quoteAssetCode: 'ZUSD',
    };
    const usdEurPair: KrakenAssetPair = {
      ...btcEurPair,
      pairCode: 'ZUSDEUR',
      altName: 'USDEUR',
      wsName: 'USD/EUR',
      baseAssetCode: 'ZUSD',
    };
    const pairs = [usdPair, usdEurPair, btcEurPair];
    const normalized = normalizeKrakenTrades([usdTrade], pairs, assets);
    expect(normalized.historyComplete).toBe(true);
    expect(normalized.dataComplete).toBe(false);
    expect(normalized.executions[0]?.grossValueEur).toBeNull();
    const unavailablePnl = calculatePositionPnl({
      portfolio: 'kraken',
      assetCode: 'XXBT',
      currentQuantity: '0.1',
      executions: normalized.executions,
      historyComplete: normalized.historyComplete,
      dataComplete: normalized.dataComplete,
      historyIssues: normalized.issues,
    });
    expect(unavailablePnl.historyComplete).toBe(true);
    expect(unavailablePnl.dataComplete).toBe(false);
    expect(unavailablePnl.realizedNetEur).toBeNull();

    const converted = normalizeKrakenTrades(
      [usdTrade],
      pairs,
      assets,
      {
        'trade-usd': {
          rate: '0.9',
          source: 'kraken-ohlc',
          pairCode: 'ZUSDEUR',
          observedAt: new Date(usdTrade.time * 1000).toISOString(),
          retrievedAt: new Date((usdTrade.time + 3600) * 1000).toISOString(),
        },
      },
    );
    expect(converted.dataComplete).toBe(true);
    expect(converted.executions[0]).toMatchObject({
      grossValueEur: '900',
      feeEur: '0.9',
      quoteConversion: {
        source: 'kraken-ohlc:ZUSDEUR',
        pairCode: 'ZUSDEUR',
      },
    });

    const invalidRatePair = normalizeKrakenTrades(
      [usdTrade],
      pairs,
      assets,
      {
        'trade-usd': {
          rate: '0.9',
          source: 'kraken-ohlc',
          pairCode: 'XXBTZEUR',
          observedAt: new Date(usdTrade.time * 1000).toISOString(),
          retrievedAt: new Date((usdTrade.time + 3600) * 1000).toISOString(),
        },
      },
    );
    expect(invalidRatePair.historyComplete).toBe(true);
    expect(invalidRatePair.dataComplete).toBe(false);

    const truncatedHistory = normalizeKrakenTrades(
      [{ ...usdTrade, pairCode: 'XXBTZEUR' }],
      pairs,
      assets,
      {},
      false,
    );
    expect(truncatedHistory.historyComplete).toBe(false);
    expect(truncatedHistory.dataComplete).toBe(true);
  });

  it('keeps Paper PnL separate from Kraken executions', () => {
    const paperExecution = execution('paper-1', 'buy', '0.1', '1000', '1', 100, 'paper');
    const paperPnl = calculatePositionPnl({
      portfolio: 'paper',
      assetCode: 'XXBT',
      currentQuantity: '0.1',
      executions: [paperExecution],
      historyComplete: true,
      currentQuote: {
        bidEur: '11000',
        source: 'kraken-ticker',
        pairCode: 'XXBTZEUR',
        retrievedAt: retrievedAt.toISOString(),
      },
      expectedExitFeeRate: '0.01',
    });

    expect(paperPnl.portfolio).toBe('paper');
    expect(paperPnl.executionSource).toBe('paper-transactions');
    expect(paperPnl.realizedStatus).toBe('estimated');
    expect(() =>
      calculatePositionPnl({
        portfolio: 'paper',
        assetCode: 'XXBT',
        currentQuantity: '0.1',
        executions: [
          paperExecution,
          execution('kraken-1', 'buy', '0.1', '1000', '1', 200),
        ],
        historyComplete: true,
      }),
    ).toThrow('cannot be combined');
  });
});
