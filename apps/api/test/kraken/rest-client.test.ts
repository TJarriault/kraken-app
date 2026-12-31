import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import type { SecretRepository } from '../../src/security/secret-repository.js';
import { KrakenApiError } from '../../src/kraken/errors.js';
import {
  KrakenRestClient,
  resolveKrakenAsset,
  resolveKrakenPair,
} from '../../src/kraken/rest-client.js';

type SecretStore = Pick<SecretRepository, 'get'>;

function createSecrets(
  apiKey = 'fixture-public-key',
  apiSecret = Buffer.alloc(32, 7).toString('base64'),
): SecretStore {
  return {
    get: async (name) =>
      name === 'KRAKEN_API_KEY' ? apiKey : name === 'KRAKEN_API_SECRET' ? apiSecret : undefined,
  };
}

function createFetch(responses: unknown[]) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetchImplementation: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    const response = responses.shift();
    if (response instanceof Response) {
      return response;
    }
    if (response === undefined) {
      throw new Error('No fixture response remains.');
    }
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { calls, fetchImplementation };
}

function apiResponse(result: unknown, error: string[] = []) {
  return { error, result };
}

const tickerFixture = {
  a: ['30001.0', '1', '1.2'],
  b: ['29999.0', '1', '1.4'],
  c: ['30000.0', '0.01'],
  v: ['10', '25'],
  l: ['29000', '28000'],
  h: ['31000', '32000'],
  o: '29500',
};

const orderFixture = {
  status: 'open',
  opentm: 1_700_000_000,
  descr: { pair: 'XBT/EUR', type: 'buy', ordertype: 'limit' },
  vol: '0.10000000',
  vol_exec: '0.04000000',
  cost: '1200.00',
  fee: '3.00',
  price: '30000.00',
};

describe('Kraken REST client', () => {
  it('normalizes ticker and OHLC data without converting financial values to floats', async () => {
    const { calls, fetchImplementation } = createFetch([
      apiResponse({ XXBTZEUR: tickerFixture }),
      apiResponse({
        XXBTZEUR: [
          [1_700_000_000, '29000', '31000', '28000', '30000', '29500', '2.50', 12],
          [1_700_003_600, '30000', '32000', '29900', '31000', '30500', '1.25', 7],
        ],
        last: 1_700_003_600,
      }),
    ]);
    const client = new KrakenRestClient(createSecrets(), {
      fetch: fetchImplementation,
      minimumRequestIntervalMs: 0,
      now: () => 1_700_000_100_000,
    });

    const [ticker] = await client.getTicker(['XXBTZEUR']);
    const candles = await client.getOhlc('XXBTZEUR', 60);

    expect(ticker).toMatchObject({
      pairCode: 'XXBTZEUR',
      askPrice: '30001.0',
      bidPrice: '29999.0',
      volume24h: '25',
      source: 'kraken',
    });
    expect(candles.candles).toMatchObject([
      { close: '30000', committed: true },
      { close: '31000', committed: false },
    ]);
    expect(candles.last).toBe(1_700_003_600);
    expect(calls[0]?.url).toContain('pair=XXBTZEUR');
  });

  it('maps Kraken pair identifiers and aliases from AssetPairs metadata', async () => {
    const { fetchImplementation } = createFetch([
      apiResponse({
        XXBTZEUR: {
          altname: 'XBTEUR',
          wsname: 'XBT/EUR',
          base: 'XXBT',
          quote: 'ZEUR',
          pair_decimals: 1,
          lot_decimals: 8,
          ordermin: '0.0001',
          costmin: '0.45',
          status: 'online',
        },
      }),
    ]);
    const client = new KrakenRestClient(createSecrets(), {
      fetch: fetchImplementation,
      minimumRequestIntervalMs: 0,
    });

    const pairs = await client.getAssetPairs();

    expect(pairs[0]).toMatchObject({
      pairCode: 'XXBTZEUR',
      baseAssetCode: 'XXBT',
      quoteAssetCode: 'ZEUR',
      orderMinimum: '0.0001',
      costMinimum: '0.45',
    });
    expect(resolveKrakenPair(pairs, 'XBT/EUR')?.pairCode).toBe('XXBTZEUR');
    expect(resolveKrakenPair(pairs, 'XBTEUR')?.pairCode).toBe('XXBTZEUR');
    expect(resolveKrakenPair(pairs, 'BTC/EUR')).toBeUndefined();
  });

  it('maps asset identifiers and display aliases from Assets metadata', async () => {
    const { fetchImplementation } = createFetch([
      apiResponse({
        XXBT: {
          aclass: 'currency',
          altname: 'XBT',
          decimals: 10,
          display_decimals: 5,
          status: 'enabled',
        },
      }),
    ]);
    const client = new KrakenRestClient(createSecrets(), {
      fetch: fetchImplementation,
      minimumRequestIntervalMs: 0,
    });

    const assets = await client.getAssets();

    expect(assets[0]).toMatchObject({
      assetCode: 'XXBT',
      altName: 'XBT',
      amountDecimals: 10,
      displayDecimals: 5,
    });
    expect(resolveKrakenAsset(assets, 'XBT')?.assetCode).toBe('XXBT');
    expect(resolveKrakenAsset(assets, 'BTC')).toBeUndefined();
  });

  it('signs private read requests and returns balances as decimal strings', async () => {
    const { calls, fetchImplementation } = createFetch([
      apiResponse({ XXBT: '0.12500000', ZEUR: '123.45' }),
    ]);
    const apiSecret = Buffer.alloc(32, 7).toString('base64');
    const client = new KrakenRestClient(createSecrets('fixture-public-key', apiSecret), {
      fetch: fetchImplementation,
      minimumRequestIntervalMs: 0,
      now: () => 1_700_000_000_000,
    });

    const balances = await client.getBalances();
    const request = calls[0];
    const headers = new Headers(request?.init?.headers);

    expect(balances).toMatchObject([
      { assetCode: 'XXBT', amount: '0.12500000', source: 'kraken' },
      { assetCode: 'ZEUR', amount: '123.45', source: 'kraken' },
    ]);
    expect(request?.url).toBe('https://api.kraken.com/0/private/Balance');
    expect(request?.init?.method).toBe('POST');
    expect(String(request?.init?.body)).toContain('nonce=1700000000000000');
    expect(headers.get('API-Key')).toBe('fixture-public-key');
    expect(headers.get('API-Sign')).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(headers.get('API-Sign')).not.toBe(apiSecret);
    expect(String(request?.init?.body)).not.toContain(apiSecret);
    expect(request?.init?.redirect).toBe('error');
  });

  it('follows history cursors and preserves partially filled order amounts', async () => {
    const { calls, fetchImplementation } = createFetch([
      apiResponse({
        closed: {
          order1: { ...orderFixture, status: 'canceled', closetm: 1_700_000_050 },
        },
        cursor: { next: 'cursor-2' },
      }),
      apiResponse({
        closed: {
          order2: {
            ...orderFixture,
            status: 'closed',
            closetm: 1_700_000_100,
            vol_exec: '0.10000000',
          },
        },
      }),
    ]);
    const client = new KrakenRestClient(createSecrets(), {
      fetch: fetchImplementation,
      minimumRequestIntervalMs: 0,
    });

    const orders = await client.getClosedOrders({ start: 1_700_000_000 });

    expect(orders).toHaveLength(2);
    expect(orders[0]).toMatchObject({
      transactionId: 'order1',
      volume: '0.10000000',
      volumeExecuted: '0.04000000',
    });
    expect(orders[1]).toMatchObject({ status: 'closed', closedAt: 1_700_000_100 });
    expect(String(calls[0]?.init?.body)).toContain('with_cursor=true');
    expect(String(calls[1]?.init?.body)).toContain('cursor=cursor-2');
  });

  it('reads open partially filled orders without losing executed volume', async () => {
    const { calls, fetchImplementation } = createFetch([
      apiResponse({ open: { order1: orderFixture } }),
    ]);
    const client = new KrakenRestClient(createSecrets(), {
      fetch: fetchImplementation,
      minimumRequestIntervalMs: 0,
    });

    const orders = await client.getOpenOrders();

    expect(orders[0]).toMatchObject({
      transactionId: 'order1',
      status: 'open',
      volume: '0.10000000',
      volumeExecuted: '0.04000000',
    });
    expect(String(calls[0]?.init?.body)).not.toContain('with_cursor');
  });

  it('normalizes trade history, including order linkage and fees', async () => {
    const { fetchImplementation } = createFetch([
      apiResponse({
        trades: {
          trade1: {
            ordertxid: 'order1',
            pair: 'XBT/EUR',
            type: 'sell',
            ordertype: 'limit',
            price: '31000.00',
            cost: '310.00',
            fee: '0.80',
            vol: '0.01000000',
            time: 1_700_000_100,
          },
        },
      }),
    ]);
    const client = new KrakenRestClient(createSecrets(), {
      fetch: fetchImplementation,
      minimumRequestIntervalMs: 0,
    });

    const trades = await client.getTradesHistory();

    expect(trades[0]).toMatchObject({
      tradeId: 'trade1',
      orderTransactionId: 'order1',
      pairCode: 'XBT/EUR',
      fee: '0.80',
      volume: '0.01000000',
    });
  });

  it('maps authentication, throttling and invalid responses to explicit errors', async () => {
    const authFetch = createFetch([apiResponse({}, ['EAPI:Invalid signature'])]);
    const authClient = new KrakenRestClient(createSecrets(), {
      fetch: authFetch.fetchImplementation,
      minimumRequestIntervalMs: 0,
    });
    await expect(authClient.getBalances()).rejects.toMatchObject<KrakenApiError>({
      kind: 'authentication',
      endpoint: 'Balance',
    });

    const throttledClient = new KrakenRestClient(createSecrets(), {
      fetch: async () => new Response('', { status: 429, headers: { 'retry-after': '2' } }),
      minimumRequestIntervalMs: 0,
    });
    await expect(throttledClient.getTicker()).rejects.toMatchObject<KrakenApiError>({
      kind: 'rate_limit',
      retryAfterMs: 2000,
    });

    const invalidClient = new KrakenRestClient(createSecrets(), {
      fetch: createFetch([apiResponse({ XXBT: 'not-a-decimal' })]).fetchImplementation,
      minimumRequestIntervalMs: 0,
    });
    await expect(invalidClient.getBalances()).rejects.toMatchObject<KrakenApiError>({
      kind: 'invalid_response',
    });
  });

  it('distinguishes unknown markets and empty market data from malformed responses', async () => {
    const unknownPairClient = new KrakenRestClient(createSecrets(), {
      fetch: createFetch([apiResponse({}, ['EQuery:Unknown asset pair'])]).fetchImplementation,
      minimumRequestIntervalMs: 0,
    });
    await expect(unknownPairClient.getTicker(['NOT-A-PAIR'])).rejects.toMatchObject<KrakenApiError>({
      kind: 'missing_data',
      endpoint: 'Ticker',
    });

    const emptyTickerClient = new KrakenRestClient(createSecrets(), {
      fetch: createFetch([apiResponse({})]).fetchImplementation,
      minimumRequestIntervalMs: 0,
    });
    await expect(emptyTickerClient.getTicker()).rejects.toMatchObject<KrakenApiError>({
      kind: 'missing_data',
    });
  });

  it('honors Kraken Retry-After before starting another request', async () => {
    let clock = 1_000;
    const waits: number[] = [];
    const { fetchImplementation } = createFetch([
      new Response('', { status: 429, headers: { 'retry-after': '2' } }),
      apiResponse({ XXBTZEUR: tickerFixture }),
    ]);
    const client = new KrakenRestClient(createSecrets(), {
      fetch: fetchImplementation,
      minimumRequestIntervalMs: 1000,
      now: () => clock,
      sleep: async (milliseconds) => {
        waits.push(milliseconds);
        clock += milliseconds;
      },
    });

    await expect(client.getTicker()).rejects.toMatchObject<KrakenApiError>({
      kind: 'rate_limit',
    });
    await client.getTicker();

    expect(waits).toEqual([2000]);
  });

  it('fails closed when private credentials are missing and exposes no order-submit method', async () => {
    let callCount = 0;
    const client = new KrakenRestClient(createSecrets('', ''), {
      fetch: async () => {
        callCount += 1;
        return new Response(JSON.stringify(apiResponse({})), { status: 200 });
      },
      minimumRequestIntervalMs: 0,
    });

    await expect(client.getBalances()).rejects.toMatchObject<KrakenApiError>({
      kind: 'authentication',
    });
    expect(callCount).toBe(0);
    expect(Object.getOwnPropertyNames(Object.getPrototypeOf(client))).not.toContain('addOrder');
  });

  it('fails rather than returning a truncated history when its page limit is reached', async () => {
    const { fetchImplementation } = createFetch([
      apiResponse({ closed: { order1: { ...orderFixture, status: 'closed' } }, cursor: { next: 'c2' } }),
    ]);
    const client = new KrakenRestClient(createSecrets(), {
      fetch: fetchImplementation,
      minimumRequestIntervalMs: 0,
    });

    await expect(client.getClosedOrders({ maxPages: 1 })).rejects.toMatchObject<KrakenApiError>({
      kind: 'pagination_limit',
    });
  });
});
