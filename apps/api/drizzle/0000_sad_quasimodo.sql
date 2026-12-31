CREATE TYPE "public"."secret_name" AS ENUM('KRAKEN_API_KEY', 'KRAKEN_API_SECRET', 'GEMINI_API_KEY');--> statement-breakpoint
CREATE TABLE "stored_secrets" (
	"name" "secret_name" PRIMARY KEY NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	"iv" "bytea" NOT NULL,
	"auth_tag" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
