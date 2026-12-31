import { describe, expect, it } from 'vitest';
import type { AnalysisRepository } from '../../src/analysis/repository.ts';
import { GeminiAnalyzer } from '../../src/analysis/gemini.ts';
import { MarketAnalysisService } from '../../src/analysis/service.ts';
import type { AnalysisContextInput } from '../../src/analysis/service.ts';
import type { AnalysisContext, GeminiAnalysisResult } from '../../src/analysis/types.ts';
import type { NewsArticle } from '../../src/news/types.ts';
import { RssNewsProvider } from '../../src/news/rss-provider.ts';

const now = new Date('2026-12-31T10:00:00.000Z');

const context: AnalysisContextInput = {
  riskProfile: 'balanced',
  availableEur: '500.00',
  maxOperationEur: '100.00',
  assets: [
    {
      assetCode: 'XXBT',
      availableQuantity: '0.25',
      allowedActions: ['BUY', 'SELL'],
      maxBuyEur: '100.00',
      maxSellEur: '250.00',
      indicators: {
        sma20Eur: '80000',
        sma50Eur: '79000',
        rsi14: '28.5',
        change24hPct: '-2.1',
        change7dPct: '1.2',
        change30dPct: '4.0',
      },
    },
  ],
};

const holdResult: GeminiAnalysisResult = {
  asset: 'XXBT',
  action: 'HOLD',
  market_trend: 'SIDEWAYS',
  confidence_score: 60,
  suggested_eur_amount: null,
  target_price_eur: null,
  rationale: 'Les signaux ne confirment pas une opportunite.',
  challenge_and_risks: 'Les donnees peuvent etre incompletes.',
  news_sentiment: 'NEUTRAL',
};

function createRepository() {
  const finished: Array<{
    status: string;
    errorKind?: string;
    articleIds: readonly string[];
    newsFailures: readonly { sourceId: string; reason: string }[];
  }> = [];
  const repository: Pick<AnalysisRepository, 'saveArticles' | 'startRun' | 'finishRun'> = {
    saveArticles: async (articles) => articles.map((_, index) => ({ id: `article-${index}` })),
    startRun: async () => 'analysis-run',
    finishRun: async (_runId, record, articleIds) => {
      finished.push({
        status: record.status,
        ...(record.errorKind === undefined ? {} : { errorKind: record.errorKind }),
        articleIds,
        newsFailures: record.newsFailures,
      });
    },
  };
  return { finished, repository };
}

function feedResponse() {
  const xml = `<rss version="2.0"><channel><item><title>Market update</title><link>https://news.example/article/1</link><pubDate>Wed, 31 Dec 2026 09:30:00 GMT</pubDate><description>Recent market context</description></item></channel></rss>`;
  return new Response(xml, { headers: { 'content-type': 'application/rss+xml' } });
}

describe('market analysis service', () => {
  it('records incomplete news and does not call Gemini when no feed is configured', async () => {
    let geminiRequests = 0;
    const { finished, repository } = createRepository();
    const analyzer = new GeminiAnalyzer({
      model: 'gemini-test-model',
      secrets: { get: async () => 'fixture-secret' },
      fetch: async () => {
        geminiRequests += 1;
        return new Response('{}');
      },
    });
    const service = new MarketAnalysisService({
      newsProvider: new RssNewsProvider({ now: () => now }),
      analyzer,
      repository,
      now: () => now,
    });

    const result = await service.run([], context);

    expect(result).toEqual({ status: 'incomplete', errorKind: 'news_incomplete' });
    expect(finished).toEqual([
      { status: 'incomplete', errorKind: 'news_incomplete', articleIds: [], newsFailures: [
        { sourceId: 'configuration', reason: 'invalid_configuration' },
      ] },
    ]);
    expect(geminiRequests).toBe(0);
  });

  it('audits partial source failures and does not analyze incomplete news', async () => {
    let geminiRequests = 0;
    const { finished, repository } = createRepository();
    const service = new MarketAnalysisService({
      newsProvider: new RssNewsProvider({
        fetch: async (input) =>
          String(input).includes('broken')
            ? new Response('', { status: 429 })
            : feedResponse(),
        now: () => now,
        minimumRequestIntervalMs: 0,
      }),
      analyzer: new GeminiAnalyzer({
        model: 'gemini-test-model',
        secrets: { get: async () => 'fixture-secret' },
        fetch: async () => {
          geminiRequests += 1;
          return new Response('{}');
        },
      }),
      repository,
      now: () => now,
    });

    const result = await service.run(
      [
        { id: 'broken-source', url: 'https://broken.example/rss.xml' },
        { id: 'valid-source', url: 'https://valid.example/rss.xml' },
      ],
      context,
    );

    expect(result).toEqual({ status: 'incomplete', errorKind: 'news_incomplete' });
    expect(finished).toEqual([
      {
        status: 'incomplete',
        errorKind: 'news_incomplete',
        articleIds: ['article-0'],
        newsFailures: [{ sourceId: 'broken-source', reason: 'rate_limited' }],
      },
    ]);
    expect(geminiRequests).toBe(0);
  });

  it('limits persisted analysis context and provenance to the 20 newest articles', async () => {
    const { finished, repository } = createRepository();
    const articles: NewsArticle[] = Array.from({ length: 25 }, (_, index) => ({
      canonicalUrl: `https://news.example/article/${index}`,
      url: `https://news.example/article/${index}`,
      sourceId: 'source-one',
      sourceHost: 'news.example',
      title: `Article ${index}`,
      excerpt: 'Recent market context',
      publishedAt: new Date(now.getTime() - index * 60_000).toISOString(),
      collectedAt: now.toISOString(),
    }));
    let receivedContext: AnalysisContext | undefined;
    const service = new MarketAnalysisService({
      newsProvider: {
        collect: async () => ({
          status: 'complete',
          articles,
          failures: [],
          collectedAt: now.toISOString(),
        }),
      },
      analyzer: {
        model: 'gemini-test-model',
        promptVersion: 'test-version',
        analyze: async (input) => {
          receivedContext = input;
          return holdResult;
        },
      },
      repository,
      now: () => now,
    });

    await expect(service.run([], context)).resolves.toEqual({
      status: 'completed',
      analysis: holdResult,
    });
    expect(receivedContext?.news.articles).toHaveLength(20);
    expect(finished[0]?.articleIds).toHaveLength(20);
  });

  it('audits unexpected collection failures without exposing provider errors', async () => {
    const { finished, repository } = createRepository();
    const service = new MarketAnalysisService({
      newsProvider: {
        collect: async () => {
          throw new Error('sensitive provider detail');
        },
      },
      analyzer: new GeminiAnalyzer({
        model: 'gemini-test-model',
        secrets: { get: async () => 'fixture-secret' },
        fetch: async () => new Response('{}'),
      }),
      repository,
      now: () => now,
    });

    await expect(service.run([], context)).resolves.toEqual({
      status: 'failed',
      errorKind: 'internal_error',
    });
    expect(finished).toEqual([
      {
        status: 'failed',
        errorKind: 'internal_error',
        articleIds: [],
        newsFailures: [],
      },
    ]);
  });

  it('audits Gemini quota failures and returns no fallback analysis', async () => {
    const { finished, repository } = createRepository();
    const analyzer = new GeminiAnalyzer({
      model: 'gemini-test-model',
      secrets: { get: async () => 'fixture-secret' },
      fetch: async () => new Response('provider details', { status: 429 }),
    });
    const service = new MarketAnalysisService({
      newsProvider: new RssNewsProvider({
        fetch: async () => feedResponse(),
        now: () => now,
        minimumRequestIntervalMs: 0,
      }),
      analyzer,
      repository,
      now: () => now,
    });

    const result = await service.run(
      [{ id: 'source-one', url: 'https://feed.example/rss.xml' }],
      context,
    );

    expect(result).toEqual({ status: 'failed', errorKind: 'rate_limited' });
    expect(finished).toEqual([
      {
        status: 'failed',
        errorKind: 'rate_limited',
        articleIds: ['article-0'],
        newsFailures: [],
      },
    ]);
  });
});
