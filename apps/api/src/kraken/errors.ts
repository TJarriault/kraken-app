export type KrakenErrorKind =
  | 'authentication'
  | 'rate_limit'
  | 'unavailable'
  | 'exchange'
  | 'missing_data'
  | 'invalid_response'
  | 'pagination_limit'
  | 'invalid_request';

export class KrakenApiError extends Error {
  readonly kind: KrakenErrorKind;
  readonly endpoint: string;
  readonly exchangeCode?: string;
  readonly retryAfterMs?: number;

  constructor(
    kind: KrakenErrorKind,
    endpoint: string,
    options: { exchangeCode?: string; retryAfterMs?: number } = {},
  ) {
    super(`Kraken ${kind} error at ${endpoint}`);
    this.name = 'KrakenApiError';
    this.kind = kind;
    this.endpoint = endpoint;
    if (options.exchangeCode !== undefined) {
      this.exchangeCode = options.exchangeCode;
    }
    if (options.retryAfterMs !== undefined) {
      this.retryAfterMs = options.retryAfterMs;
    }
  }
}
