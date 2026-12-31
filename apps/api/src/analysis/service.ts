import { GeminiAnalysisError } from './gemini.ts';
import type {
  AnalysisAssetContext,
  AnalysisContext,
  AnalysisErrorKind,
  GeminiAnalysisResult,
  MarketAnalysisProvider,
} from './types.ts';
import type { AnalysisRepository } from './repository.ts';
import type { NewsCollection, NewsFeed, NewsProvider } from '../news/types.ts';

const maximumAnalysisArticles = 20;

export interface AnalysisServiceOptions {
  newsProvider: NewsProvider;
  analyzer: MarketAnalysisProvider;
  repository: Pick<AnalysisRepository, 'saveArticles' | 'startRun' | 'finishRun'>;
  now?: () => Date;
}

export interface AnalysisContextInput {
  riskProfile: AnalysisContext['riskProfile'];
  availableEur: string;
  maxOperationEur: string;
  assets: readonly AnalysisAssetContext[];
}

export type AnalysisServiceResult =
  | {
      status: 'completed';
      analysis: GeminiAnalysisResult;
    }
  | { status: 'incomplete'; errorKind: 'news_incomplete' }
  | { status: 'failed'; errorKind: AnalysisErrorKind };

export class MarketAnalysisService {
  private readonly newsProvider: NewsProvider;
  private readonly analyzer: MarketAnalysisProvider;
  private readonly repository: AnalysisServiceOptions['repository'];
  private readonly now: () => Date;

  constructor(options: AnalysisServiceOptions) {
    this.newsProvider = options.newsProvider;
    this.analyzer = options.analyzer;
    this.repository = options.repository;
    this.now = options.now ?? (() => new Date());
  }

  async run(feeds: readonly NewsFeed[], context: AnalysisContextInput): Promise<AnalysisServiceResult> {
    const startedAt = this.now();
    const runId = await this.repository.startRun({
      model: this.analyzer.model,
      promptVersion: this.analyzer.promptVersion,
      startedAt,
    });
    let articleIds: string[] = [];

    let collection: NewsCollection;
    try {
      collection = await this.newsProvider.collect(feeds);
    } catch {
      await this.repository.finishRun(
        runId,
        {
          status: 'failed',
          completedAt: this.now(),
          errorKind: 'internal_error',
          newsFailures: [],
        },
        [],
      );
      return { status: 'failed', errorKind: 'internal_error' };
    }

    const analysisArticles = collection.articles.slice(0, maximumAnalysisArticles);
    let storedArticles: Array<{ id: string }>;
    try {
      storedArticles = await this.repository.saveArticles(analysisArticles);
    } catch (error) {
      await this.repository.finishRun(
        runId,
        {
          status: 'failed',
          completedAt: this.now(),
          errorKind: 'internal_error',
          newsFailures: collection.failures,
        },
        [],
      );
      throw error;
    }
    articleIds = storedArticles.map((article) => article.id);

    if (collection.status !== 'complete' || collection.articles.length === 0) {
      await this.repository.finishRun(
        runId,
        {
          status: 'incomplete',
          completedAt: this.now(),
          errorKind: 'news_incomplete',
          newsFailures: collection.failures,
        },
        articleIds,
      );
      return { status: 'incomplete', errorKind: 'news_incomplete' };
    }

    const analysisContext: AnalysisContext = {
      ...context,
      news: {
        status: collection.status,
        articles: analysisArticles,
      },
    };
    let analysis: GeminiAnalysisResult;
    try {
      analysis = await this.analyzer.analyze(analysisContext);
    } catch (error) {
      if (error instanceof GeminiAnalysisError) {
        await this.repository.finishRun(
          runId,
          {
            status: 'failed',
            completedAt: this.now(),
            errorKind: error.kind,
            newsFailures: collection.failures,
          },
          articleIds,
        );
        return { status: 'failed', errorKind: error.kind };
      }

      await this.repository.finishRun(
        runId,
        {
          status: 'failed',
          completedAt: this.now(),
          errorKind: 'internal_error',
          newsFailures: collection.failures,
        },
        articleIds,
      );
      throw error;
    }

    await this.repository.finishRun(
      runId,
      {
        status: 'completed',
        completedAt: this.now(),
        newsFailures: collection.failures,
        result: analysis,
      },
      articleIds,
    );
    return { status: 'completed', analysis };
  }
}
