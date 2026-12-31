import { z } from 'zod';
import type { SecretRepository } from '../security/secret-repository.ts';
import { PortfolioDecimal } from '../portfolio/decimal.ts';
import { GEMINI_PROMPT_VERSION, GEMINI_SYSTEM_PROMPT } from './prompt.ts';
import { recommendationActions } from './types.ts';
import type {
  AnalysisContext,
  AnalysisErrorKind,
  GeminiAnalysisResult,
  MarketAnalysisProvider,
} from './types.ts';

const decimalStringSchema = z.string().regex(/^(?:0|[1-9]\d{0,19})(?:\.\d{1,12})?$/);
const signedDecimalStringSchema = z.string().regex(/^-?(?:0|[1-9]\d{0,19})(?:\.\d{1,12})?$/);
const actionSchema = z.enum(recommendationActions);
const resultSchema = z
  .object({
    asset: z.string().regex(/^[A-Z0-9]{2,15}$/),
    action: actionSchema,
    market_trend: z.enum(['BULLISH', 'BEARISH', 'SIDEWAYS']),
    confidence_score: z.number().int().min(0).max(100),
    suggested_eur_amount: z.number().finite().nullable(),
    target_price_eur: z.number().finite().nullable(),
    rationale: z.string().trim().min(1).max(2_000),
    challenge_and_risks: z.string().trim().min(1).max(2_000),
    news_sentiment: z.enum(['POSITIVE', 'NEGATIVE', 'NEUTRAL']),
  })
  .strict();
const modelMetadataSchema = z
  .object({
    name: z.string(),
    supportedGenerationMethods: z.array(z.string()),
  })
  .passthrough();

const contextSchema = z
  .object({
    riskProfile: z.enum(['prudent', 'balanced', 'dynamic']),
    availableEur: decimalStringSchema,
    maxOperationEur: decimalStringSchema,
    assets: z
      .array(
        z
          .object({
            assetCode: z.string().regex(/^[A-Z0-9]{2,15}$/),
            availableQuantity: decimalStringSchema,
            allowedActions: z.array(actionSchema).min(1),
            maxBuyEur: decimalStringSchema,
            maxSellEur: decimalStringSchema,
            indicators: z
              .object({
                sma20Eur: decimalStringSchema.nullable(),
                sma50Eur: decimalStringSchema.nullable(),
                rsi14: decimalStringSchema.nullable(),
                change24hPct: signedDecimalStringSchema.nullable(),
                change7dPct: signedDecimalStringSchema.nullable(),
                change30dPct: signedDecimalStringSchema.nullable(),
              })
              .strict(),
          })
          .strict(),
      )
      .min(1)
      .max(50),
    news: z
      .object({
        status: z.literal('complete'),
        articles: z
          .array(
            z
              .object({
                canonicalUrl: z.string().url().refine((value) => new URL(value).protocol === 'https:'),
                url: z.string().url().refine((value) => new URL(value).protocol === 'https:'),
                sourceId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
                sourceHost: z.string().min(1).max(253),
                title: z.string().min(1).max(300),
                excerpt: z.string().max(1_000),
                publishedAt: z.string().datetime(),
                collectedAt: z.string().datetime(),
              })
              .strict(),
          )
          .min(1)
          .max(20),
      })
      .strict(),
  })
  .strict();

const responseSchema = {
  type: 'OBJECT',
  properties: {
    asset: { type: 'STRING' },
    action: { type: 'STRING', enum: [...recommendationActions] },
    market_trend: { type: 'STRING', enum: ['BULLISH', 'BEARISH', 'SIDEWAYS'] },
    confidence_score: { type: 'INTEGER' },
    suggested_eur_amount: { type: 'NUMBER', nullable: true },
    target_price_eur: { type: 'NUMBER', nullable: true },
    rationale: { type: 'STRING' },
    challenge_and_risks: { type: 'STRING' },
    news_sentiment: { type: 'STRING', enum: ['POSITIVE', 'NEGATIVE', 'NEUTRAL'] },
  },
  required: [
    'asset',
    'action',
    'market_trend',
    'confidence_score',
    'suggested_eur_amount',
    'target_price_eur',
    'rationale',
    'challenge_and_risks',
    'news_sentiment',
  ],
} as const;

export class GeminiAnalysisError extends Error {
  readonly kind: AnalysisErrorKind;

  constructor(kind: AnalysisErrorKind) {
    super(`Gemini API request failed: ${kind}`);
    this.name = 'GeminiAnalysisError';
    this.kind = kind;
  }
}

export interface GeminiAnalyzerOptions {
  model: string;
  secrets: Pick<SecretRepository, 'get'>;
  fetch?: typeof fetch;
  timeoutMs?: number;
  maximumResponseBytes?: number;
}

function decimal(value: string): InstanceType<typeof PortfolioDecimal> {
  return new PortfolioDecimal(value);
}

function validateResult(result: GeminiAnalysisResult, context: AnalysisContext): GeminiAnalysisResult {
  const asset = context.assets.find((candidate) => candidate.assetCode === result.asset);
  if (asset === undefined) {
    throw new GeminiAnalysisError('invalid_response');
  }

  if (result.action === 'HOLD') {
    if (result.suggested_eur_amount !== null || result.target_price_eur !== null) {
      throw new GeminiAnalysisError('invalid_response');
    }
    return result;
  }

  if (
    !asset.allowedActions.includes(result.action) ||
    result.suggested_eur_amount === null ||
    result.target_price_eur === null
  ) {
    throw new GeminiAnalysisError('invalid_response');
  }

  const amount = decimal(String(result.suggested_eur_amount));
  const limit = decimal(result.action === 'BUY' ? asset.maxBuyEur : asset.maxSellEur);
  const price = decimal(String(result.target_price_eur));
  const availableLimit =
    result.action === 'BUY'
      ? PortfolioDecimal.min(
          decimal(context.availableEur),
          decimal(context.maxOperationEur),
          limit,
        )
      : limit;
  if (
    !amount.isFinite() ||
    amount.lte(0) ||
    amount.decimalPlaces() > 2 ||
    amount.gt(availableLimit) ||
    !price.isFinite() ||
    price.lte(0) ||
    price.decimalPlaces() > 8
  ) {
    throw new GeminiAnalysisError('invalid_response');
  }

  return result;
}

async function readLimitedText(response: Response, maximumBytes: number): Promise<string> {
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maximumBytes) {
    throw new GeminiAnalysisError('invalid_response');
  }
  if (response.body === null) {
    throw new GeminiAnalysisError('invalid_response');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let receivedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    receivedBytes += value.byteLength;
    if (receivedBytes > maximumBytes) {
      await reader.cancel();
      throw new GeminiAnalysisError('invalid_response');
    }
    parts.push(decoder.decode(value, { stream: true }));
  }

  parts.push(decoder.decode());
  return parts.join('');
}

export class GeminiAnalyzer implements MarketAnalysisProvider {
  readonly model: string;
  readonly promptVersion = GEMINI_PROMPT_VERSION;
  private readonly secrets: Pick<SecretRepository, 'get'>;
  private readonly fetchImplementation: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maximumResponseBytes: number;

  constructor(options: GeminiAnalyzerOptions) {
    if (!/^[a-zA-Z0-9._-]{1,128}$/.test(options.model)) {
      throw new TypeError('A valid Gemini model identifier is required.');
    }
    this.model = options.model;
    this.secrets = options.secrets;
    this.fetchImplementation = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.maximumResponseBytes = options.maximumResponseBytes ?? 64_000;

    if (this.timeoutMs < 1 || this.maximumResponseBytes < 1) {
      throw new TypeError('Gemini timeout and response limits must be positive.');
    }
  }

  async checkConnection(): Promise<void> {
    const apiKey = await this.getApiKey();
    let response: Response;
    try {
      response = await this.fetchImplementation(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}`,
        {
          method: 'GET',
          headers: {
            accept: 'application/json',
            'x-goog-api-key': apiKey,
          },
          redirect: 'error',
          signal: AbortSignal.timeout(this.timeoutMs),
        },
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new GeminiAnalysisError('timeout');
      }
      throw new GeminiAnalysisError('unavailable');
    }

    if (response.status === 401 || response.status === 403) {
      throw new GeminiAnalysisError('authentication');
    }
    if (response.status === 404) {
      throw new GeminiAnalysisError('model_not_found');
    }
    if (response.status === 429) {
      throw new GeminiAnalysisError('rate_limited');
    }
    if (response.status === 400) {
      throw new GeminiAnalysisError('request_rejected');
    }
    if (!response.ok) {
      throw new GeminiAnalysisError(response.status >= 500 ? 'unavailable' : 'request_rejected');
    }
    if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
      throw new GeminiAnalysisError('invalid_response');
    }

    let responseText: string;
    try {
      responseText = await readLimitedText(response, this.maximumResponseBytes);
    } catch (error) {
      if (error instanceof GeminiAnalysisError) {
        throw error;
      }
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new GeminiAnalysisError('timeout');
      }
      throw new GeminiAnalysisError('unavailable');
    }

    let metadata: unknown;
    try {
      metadata = JSON.parse(responseText);
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new GeminiAnalysisError('invalid_response');
      }
      throw error;
    }

    const parsedMetadata = modelMetadataSchema.safeParse(metadata);
    if (!parsedMetadata.success || parsedMetadata.data.name !== `models/${this.model}`) {
      throw new GeminiAnalysisError('invalid_response');
    }
    if (!parsedMetadata.data.supportedGenerationMethods.includes('generateContent')) {
      throw new GeminiAnalysisError('unsupported_model');
    }
  }

  async analyze(untrustedContext: AnalysisContext): Promise<GeminiAnalysisResult> {
    const parsedContext = contextSchema.safeParse(untrustedContext);
    if (!parsedContext.success) {
      throw new GeminiAnalysisError('invalid_context');
    }
    const context: AnalysisContext = parsedContext.data;
    const apiKey = await this.getApiKey();

    let response: Response;
    try {
      response = await this.fetchImplementation(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: GEMINI_SYSTEM_PROMPT }] },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: JSON.stringify({
                      riskProfile: context.riskProfile,
                      availableEur: context.availableEur,
                      maxOperationEur: context.maxOperationEur,
                      assets: context.assets,
                      news: {
                        articles: context.news.articles.map(
                          ({ sourceId, title, excerpt, publishedAt }) => ({
                            sourceId,
                            title,
                            excerpt,
                            publishedAt,
                          }),
                        ),
                      },
                    }),
                  },
                ],
              },
            ],
            generationConfig: {
              maxOutputTokens: 2_048,
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(this.timeoutMs),
        },
      );
    } catch (error) {
      if (error instanceof GeminiAnalysisError) {
        throw error;
      }
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new GeminiAnalysisError('timeout');
      }
      throw new GeminiAnalysisError('unavailable');
    }

    if (response.status === 429) {
      throw new GeminiAnalysisError('rate_limited');
    }
    if (!response.ok) {
      throw new GeminiAnalysisError(response.status >= 500 ? 'unavailable' : 'request_rejected');
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!/^application\/json(?:;|$)/i.test(contentType)) {
      throw new GeminiAnalysisError('invalid_response');
    }

    let responseText: string;
    try {
      responseText = await readLimitedText(response, this.maximumResponseBytes);
    } catch (error) {
      if (error instanceof GeminiAnalysisError) {
        throw error;
      }
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new GeminiAnalysisError('timeout');
      }
      throw new GeminiAnalysisError('unavailable');
    }
    let envelope: unknown;
    try {
      envelope = JSON.parse(responseText);
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new GeminiAnalysisError('invalid_response');
      }
      throw error;
    }

    const candidates =
      typeof envelope === 'object' && envelope !== null && 'candidates' in envelope
        ? envelope.candidates
        : undefined;
    const firstCandidate = Array.isArray(candidates) ? candidates[0] : undefined;
    const candidateContent =
      typeof firstCandidate === 'object' &&
      firstCandidate !== null &&
      'content' in firstCandidate &&
      typeof firstCandidate.content === 'object' &&
      firstCandidate.content !== null &&
      'parts' in firstCandidate.content
        ? firstCandidate.content.parts
        : undefined;
    const responseParts = Array.isArray(candidateContent) ? candidateContent : [];
    const generatedText = responseParts
      .map((part: unknown) =>
        typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string'
          ? part.text
          : '',
      )
      .join('');

    if (generatedText.length === 0) {
      throw new GeminiAnalysisError('invalid_response');
    }

    let rawResult: unknown;
    try {
      rawResult = JSON.parse(generatedText);
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new GeminiAnalysisError('invalid_response');
      }
      throw error;
    }

    const parsedResult = resultSchema.safeParse(rawResult);
    if (!parsedResult.success) {
      throw new GeminiAnalysisError('invalid_response');
    }
    return validateResult(parsedResult.data, context);
  }

  private async getApiKey(): Promise<string> {
    const apiKey = await this.secrets.get('GEMINI_API_KEY');
    if (apiKey === undefined || apiKey.trim().length === 0) {
      throw new GeminiAnalysisError('missing_api_key');
    }
    return apiKey;
  }
}
