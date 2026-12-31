import type { KrakenAsset, KrakenAssetPair, KrakenTicker } from '../kraken/types.ts';

export type PortfolioKind = 'kraken' | 'paper';

export interface PortfolioIssue {
  code: string;
  message: string;
}

export type CalculationStatus = 'exact' | 'estimated' | 'unavailable';

export interface PortfolioBalance {
  portfolio: PortfolioKind;
  assetCode: string;
  total: string | null;
  reserved: string;
  available: string | null;
  availabilityStatus: CalculationStatus;
  issues: PortfolioIssue[];
}

export interface PortfolioValuationLine extends PortfolioBalance {
  totalEur: string | null;
  reservedEur: string | null;
  availableEur: string | null;
  valuationStatus: CalculationStatus;
  valuationSource?: 'kraken-balance' | 'kraken-ticker';
  retrievedAt?: string;
}

export interface PortfolioValuation {
  portfolio: PortfolioKind;
  lines: PortfolioValuationLine[];
  knownValueEur: string;
  totalValueEur: string | null;
  status: 'complete' | 'partial';
  issues: PortfolioIssue[];
}

export interface BalanceCalculationInput {
  portfolio: PortfolioKind;
  balances: readonly PortfolioBalanceInput[];
  openOrders: readonly OpenOrderReservation[];
  pairs: readonly KrakenAssetPair[];
  assets: readonly KrakenAsset[];
}

export interface PortfolioBalanceInput {
  portfolio: PortfolioKind;
  assetCode: string;
  amount: string;
  retrievedAt: Date;
}

export interface OpenOrderReservation {
  portfolio: PortfolioKind;
  transactionId: string;
  pairCode: string;
  side: 'buy' | 'sell';
  orderType: string;
  volume: string;
  volumeExecuted: string;
  price: string;
}

export interface ValuationInput extends BalanceCalculationInput {
  tickers: readonly KrakenTicker[];
}
