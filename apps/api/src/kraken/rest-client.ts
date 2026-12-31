import { Buffer } from 'node:buffer';
import { createHash, createHmac } from 'node:crypto';
import { z } from 'zod';
import type { SecretRepository } from '../security/secret-repository.ts';
import { KrakenApiError } from './errors.ts';
import type {
  KrakenAssetPair,
  KrakenAsset,
  KrakenBalance,
  KrakenHistoryOptions,
  KrakenOhlc,
  KrakenOhlcCandle,
  KrakenOrder,
  KrakenTicker,
  KrakenTrade,
} from './types.ts';

const apiBaseUrl = 'https://api.kraken.com/0';
const decimal = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const recordSchema = z.record(z.string(), z.unknown());
const responseSchema = z.object({
  error: z.array(z.string()),
  result: recordSchema,
});

const tickerSchema = z.object({
  a: z.tuple([decimal, decimal, decimal]),
  b: z.tuple([decimal, decimal, decimal]),
  c: z.tuple([decimal, decimal]),
  v: z.tuple([decimal, decimal]),
  l: z.tuple([decimal, decimal]),
  h: z.tuple([decimal, decimal]),
  o: decimal,
});

const ohlcCandleSchema = z.tuple([
  z.number().finite(),
  decimal,
  decimal,
  decimal,
  decimal,
  decimal,
  decimal,
  z.number().int().nonnegative(),
]);

const assetPairSchema = z.object({
  altname: z.string(),
  wsname: z.string().optional(),
  base: z.string(),
  quote: z.string(),
  pair_decimals: z.number().int().nonnegative(),
  lot_decimals: z.number().int().nonnegative(),
  ordermin: decimal,
  costmin: decimal.optional(),
  status: z.string(),
});

const assetSchema = z.object({
  aclass: z.string(),
  altname: z.string(),
  decimals: z.number().int().nonnegative(),
  display_decimals: z.number().int().nonnegative(),
  status: z.string().optional(),
});

const orderSchema = z.object({
  status: z.string(),
  opentm: z.number().finite(),
  closetm: z.number().finite().optional(),
  descr: z.object({
    pair: z.string(),
    type: z.enum(['buy', 'sell']),
    ordertype: z.string(),
  }),
  vol: decimal,
  vol_exec: decimal,
  cost: decimal,
  fee: decimal,
  price: decimal,
  reason: z.string().optional(),
});

const tradeSchema = z.object({
  ordertxid: z.string(),
  pair: z.string(),
  type: z.enum(['buy', 'sell']),
  ordertype: z.string(),
  price: decimal,
  cost: decimal,
  fee: decimal,
  vol: decimal,
  time: z.number().finite(),
});

type PrivateEndpoint = 'Balance' | 'OpenOrders' | 'ClosedOrders' | 'TradesHistory';
type FormValue = string | number;

export interface KrakenRestClientOptions {
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
  minimumRequestIntervalMs?: number;
  timeoutMs?: number;
}

function parseWithSchema<T>(schema: z.ZodType<T>, value: unknown, endpoint: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new KrakenApiError('invalid_response', endpoint);
  }
  return parsed.data;
}

function parseRecord(value: unknown, endpoint: string): Record<string, unknown> {
  return parseWithSchema(recordSchema, value, endpoint);
}

function parseRetryAfter(response: Response, now: number): number | undefined {
  const header = response.headers.get('retry-after');
  if (header === null) {
    return undefined;
  }

  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }

  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

function exchangeError(error: string, endpoint: string): KrakenApiError {
  const exchangeCode = error.split(':').slice(0, 2).join(':');
  if (/^EQuery:Unknown asset pair/i.test(error)) {
    return new KrakenApiError('missing_data', endpoint, { exchangeCode });
  }
  if (/^EAPI:(Invalid key|Invalid signature|Invalid nonce|Permission denied)/i.test(error)) {
    return new KrakenApiError('authentication', endpoint, { exchangeCode });
  }
  if (/^(EService:Throttled|EAPI:Rate limit exceeded)/i.test(error)) {
    return new KrakenApiError('rate_limit', endpoint, { exchangeCode });
  }
  if (/^(EService:Unavailable|EService:Busy)/i.test(error)) {
    return new KrakenApiError('unavailable', endpoint, { exchangeCode });
  }
  return new KrakenApiError('exchange', endpoint, { exchangeCode });
}

function normalizePairCode(value: string): string {
  return value.replace(/[\\/_-]/g, '').toUpperCase();
}

function parseHistoryOptions(
  options: KrakenHistoryOptions,
  endpoint: string,
): { params: Record<string, FormValue>; maxPages: number } {
  if (
    (options.start !== undefined && (!Number.isSafeInteger(options.start) || options.start < 0)) ||
    (options.end !== undefined && (!Number.isSafeInteger(options.end) || options.end < 0)) ||
    (options.start !== undefined &&
      options.end !== undefined &&
      options.start > options.end)
  ) {
    throw new KrakenApiError('invalid_request', endpoint);
  }

  const maxPages = options.maxPages ?? 100;
  if (!Number.isSafeInteger(maxPages) || maxPages < 1 || maxPages > 1000) {
    throw new KrakenApiError('invalid_request', endpoint);
  }

  const params: Record<string, FormValue> = {};
  if (options.start !== undefined) {
    params.start = options.start;
  }
  if (options.end !== undefined) {
    params.end = options.end;
  }
  return { params, maxPages };
}

function nextCursor(value: unknown, endpoint: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const cursor = parseRecord(value, endpoint);
  if (cursor.next === undefined || cursor.next === null || cursor.next === '') {
    return undefined;
  }
  if (typeof cursor.next !== 'string') {
    throw new KrakenApiError('invalid_response', endpoint);
  }
  return cursor.next;
}

export function resolveKrakenPair(
  pairs: readonly KrakenAssetPair[],
  requestedPair: string,
): KrakenAssetPair | undefined {
  const requested = normalizePairCode(requestedPair.trim());
  if (requested.length === 0) {
    return undefined;
  }

  return pairs.find((pair) =>
    [pair.pairCode, pair.altName, pair.wsName].some(
      (alias) => alias !== undefined && normalizePairCode(alias) === requested,
    ),
  );
}

export function resolveKrakenAsset(
  assets: readonly KrakenAsset[],
  requestedAsset: string,
): KrakenAsset | undefined {
  const requested = requestedAsset.trim().toUpperCase();
  if (requested.length === 0) {
    return undefined;
  }

  return assets.find(
    (asset) =>
      asset.assetCode.toUpperCase() === requested || asset.altName.toUpperCase() === requested,
  );
}

export class KrakenRestClient {
  private readonly secrets: Pick<SecretRepository, 'get'>;
  private readonly fetchImplementation: typeof fetch;
  private readonly now: () => number;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private readonly minimumRequestIntervalMs: number;
  private readonly timeoutMs: number;
  private lastNonce = 0;
  private lastRequestAt = Number.NEGATIVE_INFINITY;
  private throttledUntil = 0;
  private requestQueue: Promise<void> = Promise.resolve();

  constructor(
    secrets: Pick<SecretRepository, 'get'>,
    options: KrakenRestClientOptions = {},
  ) {
    this.secrets = secrets;
    this.fetchImplementation = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
    this.sleep =
      options.sleep ??
      ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
    this.minimumRequestIntervalMs = options.minimumRequestIntervalMs ?? 1000;
    this.timeoutMs = options.timeoutMs ?? 10_000;

    if (
      !Number.isSafeInteger(this.minimumRequestIntervalMs) ||
      this.minimumRequestIntervalMs < 0 ||
      !Number.isSafeInteger(this.timeoutMs) ||
      this.timeoutMs < 1
    ) {
      throw new KrakenApiError('invalid_request', 'client configuration');
    }
  }

  async getBalances(): Promise<KrakenBalance[]> {
    const endpoint = 'Balance';
    const result = await this.privateRequest(endpoint);
    const retrievedAt = new Date(this.now());

    return Object.entries(result).map(([assetCode, amount]) => ({
      assetCode,
      amount: parseWithSchema(decimal, amount, endpoint),
      source: 'kraken',
      retrievedAt,
    }));
  }

  async getTicker(pairs?: readonly string[]): Promise<KrakenTicker[]> {
    if (pairs !== undefined && (pairs.length === 0 || pairs.some((pair) => pair.trim() === ''))) {
      throw new KrakenApiError('invalid_request', 'Ticker');
    }

    const params = pairs === undefined ? {} : { pair: pairs.join(',') };
    const result = await this.publicRequest('Ticker', params);
    if (Object.keys(result).length === 0) {
      throw new KrakenApiError('missing_data', 'Ticker');
    }
    const retrievedAt = new Date(this.now());

    return Object.entries(result).map(([pairCode, value]) => {
      const ticker = parseWithSchema(tickerSchema, value, 'Ticker');
      return {
        pairCode,
        askPrice: ticker.a[0],
        bidPrice: ticker.b[0],
        lastPrice: ticker.c[0],
        volume24h: ticker.v[1],
        low24h: ticker.l[1],
        high24h: ticker.h[1],
        open: ticker.o,
        source: 'kraken',
        retrievedAt,
      };
    });
  }

  async getOhlc(pair: string, intervalMinutes = 60, since?: number): Promise<KrakenOhlc> {
    const endpoint = 'OHLC';
    const supportedIntervals = new Set([1, 5, 15, 30, 60, 240, 1440, 10080, 21600]);
    if (
      pair.trim() === '' ||
      !supportedIntervals.has(intervalMinutes) ||
      (since !== undefined && (!Number.isSafeInteger(since) || since < 0))
    ) {
      throw new KrakenApiError('invalid_request', endpoint);
    }

    const params: Record<string, FormValue> = { pair, interval: intervalMinutes };
    if (since !== undefined) {
      params.since = since;
    }
    const result = await this.publicRequest(endpoint, params);
    const pairEntry = Object.entries(result).find(([key]) => key !== 'last');
    if (pairEntry === undefined) {
      throw new KrakenApiError('missing_data', endpoint);
    }

    const [pairCode, rawCandles] = pairEntry;
    const candles = parseWithSchema(z.array(ohlcCandleSchema), rawCandles, endpoint);
    const last = parseWithSchema(z.number().int().nonnegative(), result.last, endpoint);
    return {
      pairCode,
      intervalMinutes,
      candles: candles.map((candle, index) => this.mapCandle(candle, index < candles.length - 1)),
      last,
      source: 'kraken',
      retrievedAt: new Date(this.now()),
    };
  }

  async getAssetPairs(pairs?: readonly string[]): Promise<KrakenAssetPair[]> {
    if (pairs !== undefined && (pairs.length === 0 || pairs.some((pair) => pair.trim() === ''))) {
      throw new KrakenApiError('invalid_request', 'AssetPairs');
    }

    const params = pairs === undefined ? {} : { pair: pairs.join(',') };
    const result = await this.publicRequest('AssetPairs', params);
    if (Object.keys(result).length === 0) {
      throw new KrakenApiError('missing_data', 'AssetPairs');
    }
    const retrievedAt = new Date(this.now());

    return Object.entries(result).map(([pairCode, value]) => {
      const pair = parseWithSchema(assetPairSchema, value, 'AssetPairs');
      return {
        pairCode,
        altName: pair.altname,
        ...(pair.wsname === undefined ? {} : { wsName: pair.wsname }),
        baseAssetCode: pair.base,
        quoteAssetCode: pair.quote,
        priceDecimals: pair.pair_decimals,
        volumeDecimals: pair.lot_decimals,
        orderMinimum: pair.ordermin,
        ...(pair.costmin === undefined ? {} : { costMinimum: pair.costmin }),
        status: pair.status,
        source: 'kraken',
        retrievedAt,
      };
    });
  }

  async getAssets(assets?: readonly string[]): Promise<KrakenAsset[]> {
    if (assets !== undefined && (assets.length === 0 || assets.some((asset) => asset.trim() === ''))) {
      throw new KrakenApiError('invalid_request', 'Assets');
    }

    const params = assets === undefined ? {} : { asset: assets.join(',') };
    const result = await this.publicRequest('Assets', params);
    if (Object.keys(result).length === 0) {
      throw new KrakenApiError('missing_data', 'Assets');
    }
    const retrievedAt = new Date(this.now());

    return Object.entries(result).map(([assetCode, value]) => {
      const asset = parseWithSchema(assetSchema, value, 'Assets');
      return {
        assetCode,
        altName: asset.altname,
        assetClass: asset.aclass,
        amountDecimals: asset.decimals,
        displayDecimals: asset.display_decimals,
        ...(asset.status === undefined ? {} : { status: asset.status }),
        source: 'kraken',
        retrievedAt,
      };
    });
  }

  async getOpenOrders(): Promise<KrakenOrder[]> {
    const endpoint = 'OpenOrders';
    const result = await this.privateRequest(endpoint);
    const openOrders = parseRecord(result.open, endpoint);
    return Object.entries(openOrders).map(([id, value]) => this.mapOrder(id, value, endpoint));
  }

  async getClosedOrders(options: KrakenHistoryOptions = {}): Promise<KrakenOrder[]> {
    const endpoint = 'ClosedOrders';
    const parsed = parseHistoryOptions(options, endpoint);
    return this.getAllPrivatePages(endpoint, 'closed', parsed.maxPages, parsed.params, (id, value) =>
      this.mapOrder(id, value, endpoint),
    );
  }

  async getTradesHistory(options: KrakenHistoryOptions = {}): Promise<KrakenTrade[]> {
    const endpoint = 'TradesHistory';
    const parsed = parseHistoryOptions(options, endpoint);
    return this.getAllPrivatePages(endpoint, 'trades', parsed.maxPages, parsed.params, (id, value) =>
      this.mapTrade(id, value, endpoint),
    );
  }

  private async publicRequest(
    endpoint: 'Ticker' | 'OHLC' | 'AssetPairs' | 'Assets',
    params: Record<string, FormValue>,
  ): Promise<Record<string, unknown>> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      query.set(key, String(value));
    }
    const suffix = query.toString();
    const url = `${apiBaseUrl}/public/${endpoint}${suffix === '' ? '' : `?${suffix}`}`;
    return this.request(url, endpoint, { method: 'GET' });
  }

  private async privateRequest(
    endpoint: PrivateEndpoint,
    params: Record<string, FormValue> = {},
  ): Promise<Record<string, unknown>> {
    const [apiKey, apiSecret] = await Promise.all([
      this.secrets.get('KRAKEN_API_KEY'),
      this.secrets.get('KRAKEN_API_SECRET'),
    ]);
    if (
      apiKey === undefined ||
      apiKey.trim() === '' ||
      apiKey !== apiKey.trim() ||
      apiSecret === undefined
    ) {
      throw new KrakenApiError('authentication', endpoint);
    }

    const decodedSecret = Buffer.from(apiSecret, 'base64');
    if (decodedSecret.length === 0 || decodedSecret.toString('base64') !== apiSecret) {
      throw new KrakenApiError('authentication', endpoint);
    }

    return this.request(`${apiBaseUrl}/private/${endpoint}`, endpoint, () => {
      const nonce = this.nextNonce();
      const form = new URLSearchParams({ nonce });
      for (const [key, value] of Object.entries(params)) {
        form.set(key, String(value));
      }
      const body = form.toString();
      const path = `/0/private/${endpoint}`;
      const signature = createHmac('sha512', decodedSecret)
        .update(path)
        .update(createHash('sha256').update(nonce + body).digest())
        .digest('base64');

      return {
        method: 'POST',
        headers: {
          'API-Key': apiKey,
          'API-Sign': signature,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      };
    });
  }

  private async request(
    url: string,
    endpoint: string,
    createInit: RequestInit | (() => RequestInit),
  ): Promise<Record<string, unknown>> {
    await this.waitForRequestSlot();

    let response: Response;
    try {
      const init = typeof createInit === 'function' ? createInit() : createInit;
      response = await this.fetchImplementation(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new KrakenApiError('unavailable', endpoint);
    }

    if (!response.ok) {
      const isPrivateEndpoint = url.includes('/private/');
      if (isPrivateEndpoint && (response.status === 401 || response.status === 403)) {
        throw new KrakenApiError('authentication', endpoint);
      }
      if (response.status === 429 || response.status === 418) {
        const retryAfterMs = parseRetryAfter(response, this.now());
        this.throttledUntil = Math.max(
          this.throttledUntil,
          this.now() + (retryAfterMs ?? this.minimumRequestIntervalMs),
        );
        throw new KrakenApiError('rate_limit', endpoint, {
          ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
        });
      }
      if (response.status >= 500) {
        throw new KrakenApiError('unavailable', endpoint);
      }
      throw new KrakenApiError('exchange', endpoint);
    }

    let rawResponse: unknown;
    try {
      rawResponse = await response.json();
    } catch {
      throw new KrakenApiError('invalid_response', endpoint);
    }

    const parsed = responseSchema.safeParse(rawResponse);
    if (!parsed.success) {
      throw new KrakenApiError('invalid_response', endpoint);
    }
    if (parsed.data.error.length > 0) {
      const error = exchangeError(parsed.data.error[0] ?? 'Unknown Kraken error', endpoint);
      if (error.kind === 'rate_limit') {
        this.throttledUntil = Math.max(
          this.throttledUntil,
          this.now() + this.minimumRequestIntervalMs,
        );
      }
      throw error;
    }
    return parsed.data.result;
  }

  private async getAllPrivatePages<T>(
    endpoint: PrivateEndpoint,
    dataKey: string,
    maxPages: number,
    params: Record<string, FormValue>,
    mapItem: (id: string, value: unknown) => T,
  ): Promise<T[]> {
    const results: T[] = [];
    const visitedCursors = new Set<string>();
    let cursor: string | undefined;

    for (let page = 0; page < maxPages; page += 1) {
      const pageParams: Record<string, FormValue> = { ...params, with_cursor: 'true' };
      if (cursor !== undefined) {
        pageParams.cursor = cursor;
      }

      const result = await this.privateRequest(endpoint, pageParams);
      const pageItems = parseRecord(result[dataKey], endpoint);
      results.push(...Object.entries(pageItems).map(([id, value]) => mapItem(id, value)));

      const next = nextCursor(result.cursor, endpoint);
      if (next === undefined) {
        return results;
      }
      if (visitedCursors.has(next)) {
        throw new KrakenApiError('invalid_response', endpoint);
      }
      visitedCursors.add(next);
      cursor = next;
    }

    throw new KrakenApiError('pagination_limit', endpoint);
  }

  private mapOrder(id: string, value: unknown, endpoint: string): KrakenOrder {
    const order = parseWithSchema(orderSchema, value, endpoint);
    return {
      transactionId: id,
      status: order.status,
      pairCode: order.descr.pair,
      side: order.descr.type,
      orderType: order.descr.ordertype,
      volume: order.vol,
      volumeExecuted: order.vol_exec,
      cost: order.cost,
      fee: order.fee,
      price: order.price,
      openedAt: order.opentm,
      ...(order.closetm === undefined ? {} : { closedAt: order.closetm }),
      ...(order.reason === undefined ? {} : { reason: order.reason }),
      source: 'kraken',
      retrievedAt: new Date(this.now()),
    };
  }

  private mapTrade(id: string, value: unknown, endpoint: string): KrakenTrade {
    const trade = parseWithSchema(tradeSchema, value, endpoint);
    return {
      tradeId: id,
      orderTransactionId: trade.ordertxid,
      pairCode: trade.pair,
      side: trade.type,
      orderType: trade.ordertype,
      price: trade.price,
      cost: trade.cost,
      fee: trade.fee,
      volume: trade.vol,
      time: trade.time,
      source: 'kraken',
      retrievedAt: new Date(this.now()),
    };
  }

  private mapCandle(
    candle: z.infer<typeof ohlcCandleSchema>,
    committed: boolean,
  ): KrakenOhlcCandle {
    return {
      time: candle[0],
      open: candle[1],
      high: candle[2],
      low: candle[3],
      close: candle[4],
      vwap: candle[5],
      volume: candle[6],
      tradeCount: candle[7],
      committed,
    };
  }

  private nextNonce(): string {
    const candidate = Math.floor(this.now() * 1000);
    if (!Number.isSafeInteger(candidate)) {
      throw new KrakenApiError('invalid_request', 'nonce');
    }
    this.lastNonce = Math.max(candidate, this.lastNonce + 1);
    return String(this.lastNonce);
  }

  private async waitForRequestSlot(): Promise<void> {
    const previous = this.requestQueue;
    let release = () => {};
    this.requestQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;

    try {
      const now = this.now();
      const delay = Math.max(
        this.minimumRequestIntervalMs - (now - this.lastRequestAt),
        this.throttledUntil - now,
      );
      if (delay > 0) {
        await this.sleep(delay);
      }
      this.lastRequestAt = this.now();
    } finally {
      release();
    }
  }
}
