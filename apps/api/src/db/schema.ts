import {
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { SecretName } from '@kraken/shared';
import type { GeminiAnalysisResult } from '../analysis/types.ts';
import type { NewsFeedFailure } from '../news/types.ts';

const secretNames = [
  'KRAKEN_API_KEY',
  'KRAKEN_API_SECRET',
  'GEMINI_API_KEY',
] as const satisfies readonly SecretName[];
export const secretNameEnum = pgEnum('secret_name', secretNames);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const storedSecrets = pgTable('stored_secrets', {
  name: secretNameEnum('name').primaryKey(),
  ciphertext: bytea('ciphertext').notNull(),
  iv: bytea('iv').notNull(),
  authTag: bytea('auth_tag').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const analysisRunStatusEnum = pgEnum('analysis_run_status', [
  'running',
  'completed',
  'incomplete',
  'failed',
]);

export const marketNewsArticles = pgTable('market_news_articles', {
  id: uuid('id').defaultRandom().primaryKey(),
  canonicalUrl: text('canonical_url').notNull().unique(),
  url: text('url').notNull(),
  sourceId: text('source_id').notNull(),
  sourceHost: text('source_host').notNull(),
  title: text('title').notNull(),
  excerpt: text('excerpt').notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
  collectedAt: timestamp('collected_at', { withTimezone: true }).notNull(),
});

export const marketNewsFeeds = pgTable('market_news_feeds', {
  id: text('id').primaryKey(),
  url: text('url').notNull(),
});

export const marketAnalysisRuns = pgTable('market_analysis_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  status: analysisRunStatusEnum('status').notNull().default('running'),
  provider: text('provider').notNull().default('google-gemini'),
  model: text('model').notNull(),
  promptVersion: text('prompt_version').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  errorKind: text('error_kind'),
  newsFailures: jsonb('news_failures').$type<NewsFeedFailure[]>().notNull().default([]),
  result: jsonb('result').$type<GeminiAnalysisResult>(),
});

export const analysisRunArticles = pgTable(
  'analysis_run_articles',
  {
    runId: uuid('run_id')
      .notNull()
      .references(() => marketAnalysisRuns.id, { onDelete: 'cascade' }),
    articleId: uuid('article_id')
      .notNull()
      .references(() => marketNewsArticles.id, { onDelete: 'restrict' }),
  },
  (table) => [primaryKey({ columns: [table.runId, table.articleId] })],
);

export const recommendationActionEnum = pgEnum('recommendation_action', ['BUY', 'SELL']);
export const recommendationDecisionEnum = pgEnum('recommendation_decision', [
  'pending',
  'approved',
  'refused',
  'expired',
]);
export const recommendationOrderStatusEnum = pgEnum('recommendation_order_status', [
  'not_submitted',
  'submitted',
  'open',
  'partially_filled',
  'filled',
  'cancelled',
  'rejected',
  'unknown',
]);

export const marketRecommendations = pgTable(
  'market_recommendations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    analysisRunId: uuid('analysis_run_id')
      .notNull()
      .references(() => marketAnalysisRuns.id, { onDelete: 'restrict' }),
    assetCode: text('asset_code').notNull(),
    pairCode: text('pair_code').notNull(),
    action: recommendationActionEnum('action').notNull(),
    marketTrend: text('market_trend').notNull(),
    confidenceScore: integer('confidence_score').notNull(),
    suggestedEurAmount: numeric('suggested_eur_amount', { precision: 38, scale: 18 }).notNull(),
    targetPriceEur: numeric('target_price_eur', { precision: 38, scale: 18 }).notNull(),
    rationale: text('rationale').notNull(),
    challengeAndRisks: text('challenge_and_risks').notNull(),
    newsSentiment: text('news_sentiment').notNull(),
    decision: recommendationDecisionEnum('decision').notNull().default('pending'),
    orderStatus: recommendationOrderStatusEnum('order_status').notNull().default('not_submitted'),
    exchangeOrderId: text('exchange_order_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionReason: text('decision_reason'),
  },
  (table) => [
    index('market_recommendations_pending_expiry_idx').on(table.decision, table.expiresAt),
    index('market_recommendations_created_at_idx').on(table.createdAt),
  ],
);

export const paperPortfolios = pgTable('paper_portfolios', {
  id: text('id').primaryKey().default('default'),
  initialCashEur: numeric('initial_cash_eur', { precision: 38, scale: 18 }).notNull(),
  cashBalanceEur: numeric('cash_balance_eur', { precision: 38, scale: 18 }).notNull(),
  takerFeeRate: numeric('taker_fee_rate', { precision: 18, scale: 12 }).notNull(),
  initializedAt: timestamp('initialized_at', { withTimezone: true }).notNull().defaultNow(),
});

export const paperPositions = pgTable('paper_positions', {
  assetCode: text('asset_code').primaryKey(),
  quantity: numeric('quantity', { precision: 38, scale: 18 }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const paperTransactions = pgTable(
  'paper_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    idempotencyKey: text('idempotency_key').notNull(),
    recommendationId: uuid('recommendation_id')
      .notNull()
      .references(() => marketRecommendations.id, { onDelete: 'restrict' }),
    assetCode: text('asset_code').notNull(),
    pairCode: text('pair_code').notNull(),
    action: recommendationActionEnum('action').notNull(),
    notionalEur: numeric('notional_eur', { precision: 38, scale: 18 }).notNull(),
    budgetEur: numeric('budget_eur', { precision: 38, scale: 18 }).notNull(),
    quantity: numeric('quantity', { precision: 38, scale: 18 }).notNull(),
    priceEur: numeric('price_eur', { precision: 38, scale: 18 }).notNull(),
    feeEur: numeric('fee_eur', { precision: 38, scale: 18 }).notNull(),
    feeRate: numeric('fee_rate', { precision: 18, scale: 12 }).notNull(),
    priceSource: text('price_source').notNull().default('kraken-ticker'),
    quotedAt: timestamp('quoted_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('paper_transactions_idempotency_key_idx').on(table.idempotencyKey),
    index('paper_transactions_recommendation_idx').on(table.recommendationId),
  ],
);
