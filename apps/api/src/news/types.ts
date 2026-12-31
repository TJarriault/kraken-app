export interface NewsFeed {
  id: string;
  url: string;
}

export interface NewsArticle {
  canonicalUrl: string;
  url: string;
  sourceId: string;
  sourceHost: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  collectedAt: string;
}

export type NewsCollectionStatus = 'complete' | 'partial' | 'unavailable';

export type NewsFeedFailureReason =
  | 'invalid_configuration'
  | 'request_failed'
  | 'timeout'
  | 'rate_limited'
  | 'invalid_response'
  | 'response_too_large';

export interface NewsFeedFailure {
  sourceId: string;
  reason: NewsFeedFailureReason;
}

export interface NewsCollection {
  status: NewsCollectionStatus;
  articles: NewsArticle[];
  failures: NewsFeedFailure[];
  collectedAt: string;
}

export interface NewsProvider {
  collect(feeds: readonly NewsFeed[]): Promise<NewsCollection>;
}

export interface NewsFeedRepository {
  list(): Promise<NewsFeed[]>;
  replace(feeds: readonly NewsFeed[]): Promise<void>;
}
