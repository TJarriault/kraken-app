import { isIP } from 'node:net';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type {
  NewsArticle,
  NewsCollection,
  NewsFeed,
  NewsFeedFailureReason,
  NewsProvider,
} from './types.ts';

const hourMs = 60 * 60 * 1000;
const sourceIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const allowedContentType = /^(application|text)\/(rss\+xml|atom\+xml|xml|rdf\+xml)(;|$)/i;
const trackingQueryParameter = /^(?:utm_.+|fbclid|gclid|mc_[ce]id|ref)$/i;
const sensitiveQueryParameterNames = [
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'password',
  'credential',
  'apikey',
  'accesskey',
  'privatekey',
  'clientsecret',
  'auth',
  'authorization',
  'signature',
  'sig',
  'key',
];

export interface RssProviderOptions {
  fetch?: typeof fetch;
  now?: () => Date;
  delay?: (milliseconds: number) => Promise<void>;
  timeoutMs?: number;
  minimumRequestIntervalMs?: number;
  maximumFeeds?: number;
  maximumItemsPerFeed?: number;
  maximumArticles?: number;
  maximumResponseBytes?: number;
  maximumExcerptCharacters?: number;
}

interface FeedDocument {
  entries: Record<string, unknown>[];
}

class FeedError extends Error {
  readonly reason: NewsFeedFailureReason;

  constructor(reason: NewsFeedFailureReason) {
    super(reason);
    this.name = 'FeedError';
    this.reason = reason;
  }
}

function isSensitiveQueryParameter(name: string): boolean {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return sensitiveQueryParameterNames.some(
    (sensitiveName) =>
      normalized === sensitiveName ||
      (sensitiveName !== 'key' && normalized.endsWith(sensitiveName)),
  );
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: false,
  removeNSPrefix: true,
  maxNestedTags: 32,
});

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asArray(value: unknown): unknown[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

function textValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  const record = objectValue(value);
  return typeof record?.['#text'] === 'string' ? record['#text'] : '';
}

function decodeXmlUrl(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function xmlText(value: unknown, maximumCharacters: number): string {
  return textValue(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximumCharacters);
}

function publicHttpsUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
    if (
      url.protocol !== 'https:' ||
      url.username !== '' ||
      url.password !== '' ||
      isIP(hostname) !== 0 ||
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      return undefined;
    }
    return url;
  } catch {
    return undefined;
  }
}

export function isValidNewsFeed(feed: NewsFeed | null | undefined): boolean {
  if (
    feed === null ||
    feed === undefined ||
    typeof feed.id !== 'string' ||
    typeof feed.url !== 'string'
  ) {
    return false;
  }
  const url = publicHttpsUrl(feed.url);
  return (
    sourceIdPattern.test(feed.id) &&
    url !== undefined &&
    url.port === '' &&
    url.hash === '' &&
    ![...url.searchParams.keys()].some(isSensitiveQueryParameter)
  );
}

export function isValidNewsFeedConfiguration(
  feeds: readonly NewsFeed[],
  maximumFeeds = 10,
): boolean {
  if (feeds.length > maximumFeeds) {
    return false;
  }

  const sourceIds = new Set<string>();
  for (const feed of feeds) {
    if (!isValidNewsFeed(feed) || sourceIds.has(feed.id)) {
      return false;
    }
    sourceIds.add(feed.id);
  }
  return true;
}

function articleUrl(value: string): { canonicalUrl: string; url: string } | undefined {
  const parsed = publicHttpsUrl(value);
  if (parsed === undefined) {
    return undefined;
  }
  const keysToRemove: string[] = [];
  parsed.searchParams.forEach((_value, key) => {
    if (isSensitiveQueryParameter(key) || trackingQueryParameter.test(key)) {
      keysToRemove.push(key);
    }
  });
  for (const key of keysToRemove) {
    parsed.searchParams.delete(key);
  }
  parsed.hash = '';
  return { canonicalUrl: parsed.href, url: parsed.href };
}

function atomLink(value: unknown): string {
  for (const candidate of asArray(value)) {
    const record = objectValue(candidate);
    if (
      typeof record?.['@_href'] === 'string' &&
      (record['@_rel'] === undefined || record['@_rel'] === 'alternate')
    ) {
      return record['@_href'];
    }
  }
  return textValue(value);
}

function parseFeed(xml: string): FeedDocument {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new FeedError('invalid_response');
  }
  const validation = XMLValidator.validate(xml);
  if (validation !== true) {
    throw new FeedError('invalid_response');
  }

  const parsed: unknown = parser.parse(xml);
  const root = objectValue(parsed);
  const rss = objectValue(root?.rss);
  const channel = objectValue(rss?.channel);
  const atom = objectValue(root?.feed);
  const recognizedFeed = channel !== undefined || atom !== undefined;
  if (!recognizedFeed) {
    throw new FeedError('invalid_response');
  }

  const rawEntries = channel?.item ?? rss?.item ?? atom?.entry;
  const entries = asArray(rawEntries)
    .map(objectValue)
    .filter((entry): entry is Record<string, unknown> => entry !== undefined);

  return { entries };
}

function toArticle(
  entry: Record<string, unknown>,
  feed: NewsFeed,
  sourceHost: string,
  now: Date,
  maximumExcerptCharacters: number,
): NewsArticle | undefined {
  const title = xmlText(entry.title, 300);
  const excerpt = xmlText(
    entry.description ?? entry.summary ?? entry.content ?? entry.encoded,
    maximumExcerptCharacters,
  );
  const linkValue = entry.link;
  const rawUrl = decodeXmlUrl(
    typeof linkValue === 'object' ? atomLink(linkValue) : textValue(linkValue),
  );
  const canonical = articleUrl(rawUrl);
  const rawPublishedAt = textValue(entry.pubDate ?? entry.published ?? entry.updated ?? entry.date);
  const published = new Date(rawPublishedAt);

  if (
    title.length === 0 ||
    canonical === undefined ||
    rawPublishedAt.length === 0 ||
    !Number.isFinite(published.getTime()) ||
    published.getTime() > now.getTime() ||
    now.getTime() - published.getTime() > 24 * hourMs
  ) {
    return undefined;
  }

  return {
    ...canonical,
    sourceId: feed.id,
    sourceHost,
    title,
    excerpt,
    publishedAt: published.toISOString(),
    collectedAt: now.toISOString(),
  };
}

async function readLimitedBody(response: Response, maximumBytes: number): Promise<string> {
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maximumBytes) {
    throw new FeedError('response_too_large');
  }
  if (response.body === null) {
    throw new FeedError('invalid_response');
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
      throw new FeedError('response_too_large');
    }
    parts.push(decoder.decode(value, { stream: true }));
  }

  parts.push(decoder.decode());
  return parts.join('');
}

export class RssNewsProvider implements NewsProvider {
  private readonly fetchImplementation: typeof fetch;
  private readonly now: () => Date;
  private readonly delay: (milliseconds: number) => Promise<void>;
  private readonly timeoutMs: number;
  private readonly minimumRequestIntervalMs: number;
  private readonly maximumFeeds: number;
  private readonly maximumItemsPerFeed: number;
  private readonly maximumArticles: number;
  private readonly maximumResponseBytes: number;
  private readonly maximumExcerptCharacters: number;

  constructor(options: RssProviderOptions = {}) {
    this.fetchImplementation = options.fetch ?? fetch;
    this.now = options.now ?? (() => new Date());
    this.delay = options.delay ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
    this.timeoutMs = options.timeoutMs ?? 8_000;
    this.minimumRequestIntervalMs = options.minimumRequestIntervalMs ?? 1_000;
    this.maximumFeeds = options.maximumFeeds ?? 10;
    this.maximumItemsPerFeed = options.maximumItemsPerFeed ?? 50;
    this.maximumArticles = options.maximumArticles ?? 100;
    this.maximumResponseBytes = options.maximumResponseBytes ?? 1_000_000;
    this.maximumExcerptCharacters = options.maximumExcerptCharacters ?? 1_000;

    if (
      this.timeoutMs < 1 ||
      this.minimumRequestIntervalMs < 0 ||
      this.maximumFeeds < 1 ||
      this.maximumItemsPerFeed < 1 ||
      this.maximumArticles < 1 ||
      this.maximumResponseBytes < 1 ||
      this.maximumExcerptCharacters < 1
    ) {
      throw new TypeError('RSS provider limits must be positive (request interval may be zero).');
    }
  }

  async collect(feeds: readonly NewsFeed[]): Promise<NewsCollection> {
    const collectedAt = this.now();
    const articlesByUrl = new Map<string, NewsArticle>();
    const failures: NewsCollection['failures'] = [];
    let validFeeds = 0;
    let requestsStarted = 0;
    const seenSourceIds = new Set<string>();

    if (feeds.length === 0) {
      return {
        status: 'unavailable',
        articles: [],
        failures: [{ sourceId: 'configuration', reason: 'invalid_configuration' }],
        collectedAt: collectedAt.toISOString(),
      };
    }

    if (feeds.length > this.maximumFeeds) {
      return {
        status: 'unavailable',
        articles: [],
        failures: [{ sourceId: 'configuration', reason: 'invalid_configuration' }],
        collectedAt: collectedAt.toISOString(),
      };
    }

    for (const feed of feeds) {
      if (articlesByUrl.size >= this.maximumArticles) {
        break;
      }
      const sourceId = typeof feed?.id === 'string' ? feed.id : '';
      const sourceUrl = typeof feed?.url === 'string' ? feed.url : '';
      const feedUrl = publicHttpsUrl(sourceUrl);
      if (
        !isValidNewsFeed(feed) ||
        seenSourceIds.has(sourceId) ||
        feedUrl === undefined
      ) {
        failures.push({ sourceId: sourceIdPattern.test(sourceId) ? sourceId : 'configuration', reason: 'invalid_configuration' });
        continue;
      }
      seenSourceIds.add(sourceId);

      if (requestsStarted > 0) {
        await this.delay(this.minimumRequestIntervalMs);
      }
      requestsStarted += 1;

      try {
        const response = await this.fetchImplementation(feedUrl, {
          method: 'GET',
          headers: { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
          redirect: 'error',
          signal: AbortSignal.timeout(this.timeoutMs),
        });

        if (response.status === 429) {
          throw new FeedError('rate_limited');
        }
        if (!response.ok) {
          throw new FeedError('request_failed');
        }

        const contentType = response.headers.get('content-type') ?? '';
        if (!allowedContentType.test(contentType)) {
          throw new FeedError('invalid_response');
        }

        const xml = await readLimitedBody(response, this.maximumResponseBytes);
        const document = parseFeed(xml);
        const sourceHost = feedUrl.hostname.replace(/\.$/, '').toLowerCase();
        validFeeds += 1;

        for (const entry of document.entries.slice(0, this.maximumItemsPerFeed)) {
          if (articlesByUrl.size >= this.maximumArticles) {
            break;
          }
          const article = toArticle(
            entry,
            feed,
            sourceHost,
            collectedAt,
            this.maximumExcerptCharacters,
          );
          if (article !== undefined && !articlesByUrl.has(article.canonicalUrl)) {
            articlesByUrl.set(article.canonicalUrl, article);
          }
        }
      } catch (error) {
        failures.push({
          sourceId: feed.id,
          reason:
            error instanceof FeedError
              ? error.reason
              : error instanceof DOMException && error.name === 'TimeoutError'
                ? 'timeout'
                : 'request_failed',
        });
      }

    }

    return {
      status: validFeeds === 0 ? 'unavailable' : failures.length > 0 ? 'partial' : 'complete',
      articles: [...articlesByUrl.values()].sort(
        (left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt),
      ),
      failures,
      collectedAt: collectedAt.toISOString(),
    };
  }
}
