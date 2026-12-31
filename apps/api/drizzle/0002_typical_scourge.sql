CREATE TABLE "market_news_feeds" (
	"id" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "market_analysis_runs" ADD COLUMN "news_failures" jsonb DEFAULT '[]'::jsonb NOT NULL;