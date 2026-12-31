import { resolveKrakenAsset, resolveKrakenPair } from '../kraken/rest-client.ts';
import type { KrakenRestClient } from '../kraken/rest-client.ts';
import type { PaperMarketQuote, PaperQuoteProvider } from './types.ts';

export class KrakenPaperQuoteProvider implements PaperQuoteProvider {
  private readonly kraken: Pick<KrakenRestClient, 'getAssets' | 'getAssetPairs' | 'getTicker'>;

  constructor(
    kraken: Pick<KrakenRestClient, 'getAssets' | 'getAssetPairs' | 'getTicker'>,
  ) {
    this.kraken = kraken;
  }

  async getQuote(pairCode: string): Promise<PaperMarketQuote> {
    const pairs = await this.kraken.getAssetPairs([pairCode]);
    const pair = resolveKrakenPair(pairs, pairCode);
    if (pair === undefined || pair.status !== 'online') {
      throw new Error('Paper pair is not available.');
    }
    const [assets, tickers] = await Promise.all([
      this.kraken.getAssets([pair.quoteAssetCode]),
      this.kraken.getTicker([pair.pairCode]),
    ]);
    const quoteAsset = resolveKrakenAsset(assets, pair.quoteAssetCode);
    const ticker = tickers.find((item) => item.pairCode === pair.pairCode);
    if (
      quoteAsset?.altName.toUpperCase() !== 'EUR' ||
      ticker === undefined ||
      ticker.retrievedAt > new Date()
    ) {
      throw new Error('A current direct-EUR ticker is unavailable.');
    }
    return {
      pair,
      askPrice: ticker.askPrice,
      bidPrice: ticker.bidPrice,
      retrievedAt: ticker.retrievedAt,
    };
  }
}
