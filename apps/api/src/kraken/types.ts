export interface KrakenProvenance {
  source: 'kraken';
  retrievedAt: Date;
}

export interface KrakenBalance extends KrakenProvenance {
  assetCode: string;
  amount: string;
}

export interface KrakenAsset extends KrakenProvenance {
  assetCode: string;
  altName: string;
  assetClass: string;
  amountDecimals: number;
  displayDecimals: number;
  status?: string;
}

export interface KrakenTicker extends KrakenProvenance {
  pairCode: string;
  askPrice: string;
  bidPrice: string;
  lastPrice: string;
  volume24h: string;
  low24h: string;
  high24h: string;
  open: string;
}

export interface KrakenOhlcCandle {
  time: number;
  open: string;
  high: string;
  low: string;
  close: string;
  vwap: string;
  volume: string;
  tradeCount: number;
  committed: boolean;
}

export interface KrakenOhlc extends KrakenProvenance {
  pairCode: string;
  intervalMinutes: number;
  candles: KrakenOhlcCandle[];
  last: number;
}

export interface KrakenAssetPair extends KrakenProvenance {
  pairCode: string;
  altName: string;
  wsName?: string;
  baseAssetCode: string;
  quoteAssetCode: string;
  priceDecimals: number;
  volumeDecimals: number;
  orderMinimum: string;
  costMinimum?: string;
  status: string;
}

export interface KrakenOrder extends KrakenProvenance {
  transactionId: string;
  status: string;
  pairCode: string;
  side: 'buy' | 'sell';
  orderType: string;
  volume: string;
  volumeExecuted: string;
  cost: string;
  fee: string;
  price: string;
  openedAt: number;
  closedAt?: number;
  reason?: string;
}

export interface KrakenTrade extends KrakenProvenance {
  tradeId: string;
  orderTransactionId: string;
  pairCode: string;
  side: 'buy' | 'sell';
  orderType: string;
  price: string;
  cost: string;
  fee: string;
  volume: string;
  time: number;
}

export interface KrakenHistoryOptions {
  start?: number;
  end?: number;
  maxPages?: number;
}
