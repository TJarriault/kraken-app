CREATE TYPE "recommendation_action" AS ENUM ('BUY', 'SELL');
--> statement-breakpoint
CREATE TYPE "recommendation_decision" AS ENUM ('pending', 'approved', 'refused', 'expired');
--> statement-breakpoint
CREATE TYPE "recommendation_order_status" AS ENUM ('not_submitted', 'submitted', 'open', 'partially_filled', 'filled', 'cancelled', 'rejected', 'unknown');
--> statement-breakpoint
CREATE TABLE "market_recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"analysis_run_id" uuid NOT NULL REFERENCES "market_analysis_runs"("id") ON DELETE RESTRICT,
	"asset_code" text NOT NULL,
	"pair_code" text NOT NULL,
	"action" "recommendation_action" NOT NULL,
	"market_trend" text NOT NULL,
	"confidence_score" integer NOT NULL CHECK ("confidence_score" BETWEEN 0 AND 100),
	"suggested_eur_amount" numeric(38, 18) NOT NULL CHECK ("suggested_eur_amount" > 0),
	"target_price_eur" numeric(38, 18) NOT NULL CHECK ("target_price_eur" > 0),
	"rationale" text NOT NULL,
	"challenge_and_risks" text NOT NULL,
	"news_sentiment" text NOT NULL,
	"decision" "recommendation_decision" DEFAULT 'pending' NOT NULL,
	"order_status" "recommendation_order_status" DEFAULT 'not_submitted' NOT NULL,
	"exchange_order_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"decision_reason" text,
	CONSTRAINT "market_recommendations_run_asset_unique" UNIQUE ("analysis_run_id", "asset_code")
);
--> statement-breakpoint
CREATE INDEX "market_recommendations_pending_expiry_idx" ON "market_recommendations" ("decision", "expires_at");
--> statement-breakpoint
CREATE INDEX "market_recommendations_created_at_idx" ON "market_recommendations" ("created_at");
--> statement-breakpoint
CREATE TABLE "paper_portfolios" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL CHECK ("id" = 'default'),
	"initial_cash_eur" numeric(38, 18) NOT NULL CHECK ("initial_cash_eur" > 0),
	"cash_balance_eur" numeric(38, 18) NOT NULL CHECK ("cash_balance_eur" >= 0),
	"taker_fee_rate" numeric(18, 12) NOT NULL CHECK ("taker_fee_rate" >= 0 AND "taker_fee_rate" < 1),
	"initialized_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_positions" (
	"asset_code" text PRIMARY KEY NOT NULL,
	"quantity" numeric(38, 18) NOT NULL CHECK ("quantity" > 0),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idempotency_key" text NOT NULL,
	"recommendation_id" uuid NOT NULL REFERENCES "market_recommendations"("id") ON DELETE RESTRICT,
	"asset_code" text NOT NULL,
	"pair_code" text NOT NULL,
	"action" "recommendation_action" NOT NULL,
	"notional_eur" numeric(38, 18) NOT NULL CHECK ("notional_eur" > 0),
	"budget_eur" numeric(38, 18) NOT NULL CHECK ("budget_eur" > 0),
	"quantity" numeric(38, 18) NOT NULL CHECK ("quantity" > 0),
	"price_eur" numeric(38, 18) NOT NULL CHECK ("price_eur" > 0),
	"fee_eur" numeric(38, 18) NOT NULL CHECK ("fee_eur" >= 0),
	"fee_rate" numeric(18, 12) NOT NULL CHECK ("fee_rate" >= 0 AND "fee_rate" < 1),
	"price_source" text DEFAULT 'kraken-ticker' NOT NULL,
	"quoted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paper_transactions_idempotency_key_unique" UNIQUE ("idempotency_key")
);
--> statement-breakpoint
CREATE INDEX "paper_transactions_recommendation_idx" ON "paper_transactions" ("recommendation_id");
