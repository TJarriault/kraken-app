import { describe, expect, it } from 'vitest';
import {
  isValidNewsFeedConfiguration,
  RssNewsProvider,
} from '../../src/news/rss-provider.ts';

const now = new Date('2026-12-31T10:00:00.000Z');

function rssResponse(xml: string, status = 200): Response {
  return new Response(xml, {
    status,
    headers: { 'content-type': 'application/rss+xml; charset=utf-8' },
  });
}

function itemXml(
  url: string,
  title = 'Market update',
  publishedAt = 'Wed, 31 Dec 2026 09:30:00 GMT',
) {
  return `<item><title>${title}</title><link>${url.replaceAll('&', '&amp;')}</link><pubDate>${publishedAt}</pubDate><description><![CDATA[<p>Fresh <b>market</b> report<script>ignore this</script></p>]]></description></item>`;
}

function feedXml(...items: string[]) {
  return `<rss version="2.0"><channel>${items.join('')}</channel></rss>`;
}

describe('RSS news provider', () => {
  it('validates editable feeds and enforces a total article limit', async () => {
    expect(isValidNewsFeedConfiguration([])).toBe(true);
    expect(
      isValidNewsFeedConfiguration([
        { id: 'source-one', url: 'https://feed.example/rss.xml' },
        { id: 'source-two', url: 'https://other.example/rss.xml?category=crypto' },
      ]),
    ).toBe(true);
    expect(
      isValidNewsFeedConfiguration([
        { id: 'source-one', url: 'https://feed.example/rss.xml?api_key=hidden' },
      ]),
    ).toBe(false);
    expect(
      isValidNewsFeedConfiguration([
        { id: 'source-one', url: 'https://feed.example/rss.xml' },
        { id: 'source-one', url: 'https://other.example/rss.xml' },
      ]),
    ).toBe(false);
    expect(
      isValidNewsFeedConfiguration(
        Array.from({ length: 11 }, (_, index) => ({
          id: `source-${index}`,
          url: `https://feed-${index}.example/rss.xml`,
        })),
      ),
    ).toBe(false);

    const responses = [
      rssResponse(feedXml(itemXml('https://news.example/article/1'))),
      rssResponse(feedXml(itemXml('https://news.example/article/2'))),
    ];
    const provider = new RssNewsProvider({
      fetch: async () => responses.shift() ?? rssResponse('', 500),
      now: () => now,
      minimumRequestIntervalMs: 0,
      maximumArticles: 1,
    });

    const result = await provider.collect([
      { id: 'source-one', url: 'https://feed.example/rss.xml' },
      { id: 'source-two', url: 'https://other.example/rss.xml' },
    ]);

    expect(result.status).toBe('complete');
    expect(result.articles).toHaveLength(1);
  });

  it('collects recent RSS entries, strips tracking query data, limits excerpts, and deduplicates feeds', async () => {
    const responses = [
      rssResponse(
        feedXml(
          itemXml('https://news.example/article/1?utm_source=feed&api_key=secret-value'),
          itemXml(
            'https://news.example/article/old',
          'Old article',
          'Tue, 30 Dec 2026 08:00:00 GMT',
          ),
        ),
      ),
      rssResponse(feedXml(itemXml('https://news.example/article/1?ref=second-feed', 'Duplicate'))),
    ];
    const fetchImplementation: typeof fetch = async () => responses.shift() ?? rssResponse('', 500);
    const provider = new RssNewsProvider({
      fetch: fetchImplementation,
      now: () => now,
      minimumRequestIntervalMs: 0,
      maximumExcerptCharacters: 40,
    });

    const result = await provider.collect([
      { id: 'source-one', url: 'https://feed.example/rss.xml?category=crypto' },
      { id: 'source-two', url: 'https://second.example/atom.xml' },
    ]);

    expect(result.status).toBe('complete');
    expect(result.articles).toHaveLength(1);
    expect(result.articles[0]).toMatchObject({
      canonicalUrl: 'https://news.example/article/1',
      sourceId: 'source-one',
      sourceHost: 'feed.example',
      title: 'Market update',
      excerpt: 'Fresh market report',
      publishedAt: '2026-12-31T09:30:00.000Z',
      collectedAt: now.toISOString(),
    });
    expect(result.articles[0]?.excerpt).not.toContain('ignore this');
  });

  it('reports partial collection without hiding rate limits', async () => {
    const responses = [
      rssResponse('', 429),
      rssResponse(feedXml(itemXml('https://news.example/article/1'))),
    ];
    const fetchImplementation: typeof fetch = async () => responses.shift() ?? rssResponse('', 500);
    const provider = new RssNewsProvider({
      fetch: fetchImplementation,
      now: () => now,
      minimumRequestIntervalMs: 0,
    });

    const result = await provider.collect([
      { id: 'source-one', url: 'https://feed-one.example/rss.xml' },
      { id: 'source-two', url: 'https://feed-two.example/rss.xml' },
    ]);

    expect(result.status).toBe('partial');
    expect(result.failures).toEqual([{ sourceId: 'source-one', reason: 'rate_limited' }]);
    expect(result.articles).toHaveLength(1);
  });

  it('refuses insecure and local feed URLs without making a request', async () => {
    let requestCount = 0;
    const fetchImplementation: typeof fetch = async () => {
      requestCount += 1;
      return rssResponse('');
    };
    const provider = new RssNewsProvider({ fetch: fetchImplementation, now: () => now });

    const result = await provider.collect([
      { id: 'plain-http', url: 'http://feed.example/rss.xml' },
      { id: 'loopback', url: 'https://127.0.0.1/rss.xml' },
      { id: 'localhost', url: 'https://private.localhost/rss.xml' },
    ]);

    expect(result.status).toBe('unavailable');
    expect(result.failures).toHaveLength(3);
    expect(requestCount).toBe(0);
  });

  it('marks missing configured feeds as unavailable instead of implying neutral sentiment', async () => {
    const provider = new RssNewsProvider({ now: () => now });

    await expect(provider.collect([])).resolves.toMatchObject({
      status: 'unavailable',
      articles: [],
      failures: [{ sourceId: 'configuration', reason: 'invalid_configuration' }],
    });
  });

  it('rejects malformed XML and does not expose feed response content in errors', async () => {
    const provider = new RssNewsProvider({
      fetch: async () => rssResponse('<rss><channel><item>private provider body'),
      now: () => now,
      minimumRequestIntervalMs: 0,
    });

    const result = await provider.collect([{ id: 'source-one', url: 'https://feed.example/rss.xml' }]);

    expect(result.status).toBe('unavailable');
    expect(result.failures).toEqual([{ sourceId: 'source-one', reason: 'invalid_response' }]);
    expect(JSON.stringify(result)).not.toContain('private provider body');
  });
});
