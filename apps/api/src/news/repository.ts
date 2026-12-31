import { asc } from 'drizzle-orm';
import type { createDatabase } from '../db/connection.ts';
import { marketNewsFeeds } from '../db/schema.ts';
import type { NewsFeed, NewsFeedRepository } from './types.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export class PostgresNewsFeedRepository implements NewsFeedRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async list(): Promise<NewsFeed[]> {
    return this.db
      .select({ id: marketNewsFeeds.id, url: marketNewsFeeds.url })
      .from(marketNewsFeeds)
      .orderBy(asc(marketNewsFeeds.id));
  }

  async replace(feeds: readonly NewsFeed[]): Promise<void> {
    await this.db.transaction(async (transaction) => {
      await transaction.delete(marketNewsFeeds);
      if (feeds.length > 0) {
        await transaction.insert(marketNewsFeeds).values([...feeds]);
      }
    });
  }
}
