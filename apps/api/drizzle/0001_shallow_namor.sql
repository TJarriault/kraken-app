CREATE TYPE "public"."analysis_run_status" AS ENUM('running', 'completed', 'incomplete', 'failed');--> statement-breakpoint
CREATE TABLE "analysis_run_articles" (
	"run_id" uuid NOT NULL,
	"article_id" uuid NOT NULL,
	CONSTRAINT "analysis_run_articles_run_id_article_id_pk" PRIMARY KEY("run_id","article_id")
);
--> statement-breakpoint
CREATE TABLE "market_analysis_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" "analysis_run_status" DEFAULT 'running' NOT NULL,
	"provider" text DEFAULT 'google-gemini' NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"error_kind" text,
	"result" jsonb
);
--> statement-breakpoint
CREATE TABLE "market_news_articles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"canonical_url" text NOT NULL,
	"url" text NOT NULL,
	"source_id" text NOT NULL,
	"source_host" text NOT NULL,
	"title" text NOT NULL,
	"excerpt" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"collected_at" timestamp with time zone NOT NULL,
	CONSTRAINT "market_news_articles_canonical_url_unique" UNIQUE("canonical_url")
);
--> statement-breakpoint
ALTER TABLE "analysis_run_articles" ADD CONSTRAINT "analysis_run_articles_run_id_market_analysis_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."market_analysis_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_run_articles" ADD CONSTRAINT "analysis_run_articles_article_id_market_news_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."market_news_articles"("id") ON DELETE restrict ON UPDATE no action;