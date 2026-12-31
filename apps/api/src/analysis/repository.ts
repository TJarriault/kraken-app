import { eq, inArray } from 'drizzle-orm';
import type { createDatabase } from '../db/connection.ts';
import { analysisRunArticles, marketAnalysisRuns, marketNewsArticles } from '../db/schema.ts';
import type { AnalysisAuditRecord } from './types.ts';
import type { NewsArticle } from '../news/types.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export class AnalysisRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async saveArticles(articles: readonly NewsArticle[]): Promise<Array<{ id: string }>> {
    const uniqueArticles = [...new Map(articles.map((article) => [article.canonicalUrl, article])).values()];
    if (uniqueArticles.length === 0) {
      return [];
    }

    await this.db
      .insert(marketNewsArticles)
      .values(
        uniqueArticles.map((article) => ({
          ...article,
          publishedAt: new Date(article.publishedAt),
          collectedAt: new Date(article.collectedAt),
        })),
      )
      .onConflictDoNothing({ target: marketNewsArticles.canonicalUrl });

    const canonicalUrls = uniqueArticles.map((article) => article.canonicalUrl);
    const storedArticles = await this.db
      .select({ id: marketNewsArticles.id })
      .from(marketNewsArticles)
      .where(inArray(marketNewsArticles.canonicalUrl, canonicalUrls));

    if (storedArticles.length !== canonicalUrls.length) {
      throw new Error('Could not resolve all stored market news articles.');
    }
    return storedArticles;
  }

  async startRun(input: { model: string; promptVersion: string; startedAt: Date }): Promise<string> {
    const [run] = await this.db
      .insert(marketAnalysisRuns)
      .values(input)
      .returning({ id: marketAnalysisRuns.id });
    if (run === undefined) {
      throw new Error('Could not create market analysis audit record.');
    }
    return run.id;
  }

  async finishRun(
    runId: string,
    input: Omit<AnalysisAuditRecord, 'model' | 'promptVersion' | 'startedAt' | 'articleIds'>,
    articleIds: readonly string[],
  ): Promise<void> {
    await this.db.transaction(async (transaction) => {
      const [updatedRun] = await transaction
        .update(marketAnalysisRuns)
        .set({
          status: input.status,
          completedAt: input.completedAt,
          errorKind: input.errorKind ?? null,
          newsFailures: [...input.newsFailures],
          result: input.result ?? null,
        })
        .where(eq(marketAnalysisRuns.id, runId))
        .returning({ id: marketAnalysisRuns.id });

      if (updatedRun === undefined) {
        throw new Error('Market analysis audit record was not found.');
      }

      const uniqueArticleIds = [...new Set(articleIds)];
      if (uniqueArticleIds.length > 0) {
        await transaction
          .insert(analysisRunArticles)
          .values(uniqueArticleIds.map((articleId) => ({ runId, articleId })))
          .onConflictDoNothing();
      }
    });
  }
}
