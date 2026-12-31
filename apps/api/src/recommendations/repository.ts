import { and, desc, eq, gt, lte } from 'drizzle-orm';
import type { createDatabase } from '../db/connection.ts';
import {
  marketRecommendations,
  paperPortfolios,
  paperPositions,
  paperTransactions,
} from '../db/schema.ts';
import { PortfolioDecimal, formatDecimal, parseDecimal } from '../portfolio/decimal.ts';
import type {
  PaperPortfolioSnapshot,
  PaperSimulationInput,
  PaperSimulationResult,
  PaperTransactionRecord,
  RecommendationMutationResult,
  RecommendationRecord,
  WorkflowRepository,
} from './types.ts';

type Database = ReturnType<typeof createDatabase>['db'];

function recommendationRecord(
  row: typeof marketRecommendations.$inferSelect,
): RecommendationRecord {
  return {
    ...row,
    suggestedEurAmount: row.suggestedEurAmount,
    targetPriceEur: row.targetPriceEur,
  };
}

function paperTransactionRecord(
  row: typeof paperTransactions.$inferSelect,
): PaperTransactionRecord {
  return {
    ...row,
    notionalEur: row.notionalEur,
    budgetEur: row.budgetEur,
    quantity: row.quantity,
    priceEur: row.priceEur,
    feeEur: row.feeEur,
    feeRate: row.feeRate,
    priceSource: 'kraken-ticker',
  };
}

function sameSimulation(
  row: typeof paperTransactions.$inferSelect,
  input: PaperSimulationInput,
): boolean {
  return (
    row.recommendationId === input.recommendationId &&
    row.assetCode === input.assetCode &&
    row.pairCode === input.pairCode &&
    row.action === input.action &&
    row.notionalEur === input.notionalEur &&
    row.budgetEur === input.budgetEur &&
    row.quantity === input.quantity &&
    row.priceEur === input.priceEur &&
    row.feeEur === input.feeEur &&
    row.feeRate === input.feeRate &&
    row.quotedAt.getTime() === input.quotedAt.getTime()
  );
}

export class PostgresWorkflowRepository implements WorkflowRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async createRecommendation(
    input: Parameters<WorkflowRepository['createRecommendation']>[0],
  ): Promise<RecommendationRecord> {
    const [row] = await this.db.insert(marketRecommendations).values(input).returning();
    if (row === undefined) {
      throw new Error('Could not persist recommendation.');
    }
    return recommendationRecord(row);
  }

  async getRecommendation(id: string): Promise<RecommendationRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(marketRecommendations)
      .where(eq(marketRecommendations.id, id))
      .limit(1);
    return row === undefined ? undefined : recommendationRecord(row);
  }

  async listRecommendations(now: Date): Promise<RecommendationRecord[]> {
    await this.db
      .update(marketRecommendations)
      .set({ decision: 'expired', decidedAt: now, decisionReason: 'expired' })
      .where(
        and(
          eq(marketRecommendations.decision, 'pending'),
          lte(marketRecommendations.expiresAt, now),
        ),
      );

    const rows = await this.db
      .select()
      .from(marketRecommendations)
      .orderBy(desc(marketRecommendations.createdAt));
    return rows.map(recommendationRecord);
  }

  async refuseRecommendation(id: string, now: Date): Promise<RecommendationMutationResult> {
    return this.db.transaction(async (transaction) => {
      const [refused] = await transaction
        .update(marketRecommendations)
        .set({ decision: 'refused', decidedAt: now, decisionReason: 'user_refused' })
        .where(
          and(
            eq(marketRecommendations.id, id),
            eq(marketRecommendations.decision, 'pending'),
            gt(marketRecommendations.expiresAt, now),
          ),
        )
        .returning();

      if (refused !== undefined) {
        return { status: 'updated', recommendation: recommendationRecord(refused) };
      }

      const [expired] = await transaction
        .update(marketRecommendations)
        .set({ decision: 'expired', decidedAt: now, decisionReason: 'expired' })
        .where(
          and(
            eq(marketRecommendations.id, id),
            eq(marketRecommendations.decision, 'pending'),
            lte(marketRecommendations.expiresAt, now),
          ),
        )
        .returning({ id: marketRecommendations.id });
      if (expired !== undefined) {
        return { status: 'expired' };
      }

      const [existing] = await transaction
        .select({ id: marketRecommendations.id })
        .from(marketRecommendations)
        .where(eq(marketRecommendations.id, id))
        .limit(1);
      return existing === undefined ? { status: 'not_found' } : { status: 'already_decided' };
    });
  }

  async initializePaperPortfolio(input: {
    initialCashEur: string;
    takerFeeRate: string;
    initializedAt: Date;
  }): Promise<PaperPortfolioSnapshot> {
    const [row] = await this.db
      .insert(paperPortfolios)
      .values({
        id: 'default',
        initialCashEur: input.initialCashEur,
        cashBalanceEur: input.initialCashEur,
        takerFeeRate: input.takerFeeRate,
        initializedAt: input.initializedAt,
      })
      .onConflictDoNothing()
      .returning();
    if (row === undefined) {
      throw new Error('PAPER_ALREADY_INITIALIZED');
    }
    return {
      initialCashEur: row.initialCashEur,
      cashBalanceEur: row.cashBalanceEur,
      takerFeeRate: row.takerFeeRate,
      initializedAt: row.initializedAt,
      positions: [],
    };
  }

  async getPaperPortfolio(): Promise<PaperPortfolioSnapshot | undefined> {
    const [portfolio] = await this.db
      .select()
      .from(paperPortfolios)
      .where(eq(paperPortfolios.id, 'default'))
      .limit(1);
    if (portfolio === undefined) {
      return undefined;
    }
    const positions = await this.db
      .select({ assetCode: paperPositions.assetCode, quantity: paperPositions.quantity })
      .from(paperPositions)
      .orderBy(paperPositions.assetCode);
    return {
      initialCashEur: portfolio.initialCashEur,
      cashBalanceEur: portfolio.cashBalanceEur,
      takerFeeRate: portfolio.takerFeeRate,
      initializedAt: portfolio.initializedAt,
      positions,
    };
  }

  async listPaperTransactions() {
    const rows = await this.db
      .select()
      .from(paperTransactions)
      .orderBy(desc(paperTransactions.createdAt));
    return rows.map((row) => paperTransactionRecord(row));
  }

  async recordPaperSimulation(
    input: PaperSimulationInput,
    now: Date,
  ): Promise<PaperSimulationResult> {
    const recorded = await this.db.transaction(async (transaction) => {
      const [existingTransaction] = await transaction
        .select()
        .from(paperTransactions)
        .where(eq(paperTransactions.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (existingTransaction !== undefined) {
        return sameSimulation(existingTransaction, input)
          ? { status: 'recorded' as const, transaction: existingTransaction }
          : { status: 'idempotency_conflict' as const };
      }

      const [recommendation] = await transaction
        .select()
        .from(marketRecommendations)
        .where(eq(marketRecommendations.id, input.recommendationId))
        .for('update')
        .limit(1);
      if (recommendation === undefined) {
        return { status: 'not_found' as const };
      }
      const [retryTransaction] = await transaction
        .select()
        .from(paperTransactions)
        .where(eq(paperTransactions.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (retryTransaction !== undefined) {
        return sameSimulation(retryTransaction, input)
          ? { status: 'recorded' as const, transaction: retryTransaction }
          : { status: 'idempotency_conflict' as const };
      }
      if (recommendation.decision === 'expired' || recommendation.expiresAt <= now) {
        if (recommendation.decision === 'pending') {
          await transaction
            .update(marketRecommendations)
            .set({ decision: 'expired', decidedAt: now, decisionReason: 'expired' })
            .where(eq(marketRecommendations.id, recommendation.id));
        }
        return { status: 'expired' as const };
      }

      const [portfolio] = await transaction
        .select()
        .from(paperPortfolios)
        .where(eq(paperPortfolios.id, 'default'))
        .for('update')
        .limit(1);
      if (portfolio === undefined) {
        return { status: 'invalid' as const };
      }
      if (
        recommendation.assetCode !== input.assetCode ||
        recommendation.pairCode !== input.pairCode ||
        recommendation.action !== input.action ||
        portfolio.takerFeeRate !== input.feeRate
      ) {
        return { status: 'invalid' as const };
      }

      const previousTransactions = await transaction
        .select({ budgetEur: paperTransactions.budgetEur })
        .from(paperTransactions)
        .where(eq(paperTransactions.recommendationId, recommendation.id));
      const priorBudget = previousTransactions.reduce(
        (total, item) => total.plus(item.budgetEur),
        new PortfolioDecimal(0),
      );
      if (
        priorBudget.plus(input.budgetEur).greaterThan(recommendation.suggestedEurAmount)
      ) {
        return { status: 'recommendation_limit_reached' as const };
      }

      const cash = parseDecimal(portfolio.cashBalanceEur, 'paper_cash');
      const budget = parseDecimal(input.budgetEur, 'paper_budget');
      const notional = parseDecimal(input.notionalEur, 'paper_notional');
      const fee = parseDecimal(input.feeEur, 'paper_fee');
      if (
        !budget.isPositive() ||
        !notional.isPositive() ||
        fee.isNegative() ||
        (input.action === 'BUY' && !budget.equals(notional.plus(fee))) ||
        (input.action === 'SELL' && !budget.equals(notional))
      ) {
        return { status: 'invalid' as const };
      }

      let nextCash: InstanceType<typeof PortfolioDecimal>;
      if (input.action === 'BUY') {
        if (cash.lessThan(budget)) {
          return { status: 'insufficient_funds' as const };
        }
        nextCash = cash.minus(budget);
      } else {
        const [position] = await transaction
          .select()
          .from(paperPositions)
          .where(eq(paperPositions.assetCode, input.assetCode))
          .for('update')
          .limit(1);
        const quantity = parseDecimal(input.quantity, 'paper_quantity');
        const available = new PortfolioDecimal(position?.quantity ?? '0');
        if (!quantity.isPositive() || available.lessThan(quantity)) {
          return { status: 'insufficient_position' as const };
        }
        nextCash = cash.plus(notional.minus(fee));
        const remaining = available.minus(quantity);
        if (remaining.isZero()) {
          await transaction.delete(paperPositions).where(eq(paperPositions.assetCode, input.assetCode));
        } else {
          await transaction
            .update(paperPositions)
            .set({ quantity: formatDecimal(remaining, 18), updatedAt: now })
            .where(eq(paperPositions.assetCode, input.assetCode));
        }
      }

      if (input.action === 'BUY') {
        const [position] = await transaction
          .select()
          .from(paperPositions)
          .where(eq(paperPositions.assetCode, input.assetCode))
          .for('update')
          .limit(1);
        const nextQuantity = new PortfolioDecimal(position?.quantity ?? '0').plus(input.quantity);
        await transaction
          .insert(paperPositions)
          .values({
            assetCode: input.assetCode,
            quantity: formatDecimal(nextQuantity, 18),
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: paperPositions.assetCode,
            set: { quantity: formatDecimal(nextQuantity, 18), updatedAt: now },
          });
      }

      await transaction
        .update(paperPortfolios)
        .set({ cashBalanceEur: formatDecimal(nextCash, 18) })
        .where(eq(paperPortfolios.id, 'default'));
      const [transactionRow] = await transaction
        .insert(paperTransactions)
        .values({
          ...input,
          createdAt: now,
        })
        .returning();
      if (transactionRow === undefined) {
        throw new Error('Could not persist Paper transaction.');
      }
      return { status: 'recorded' as const, transaction: transactionRow };
    });

    if (recorded.status !== 'recorded') {
      return recorded;
    }
    const portfolio = await this.getPaperPortfolio();
    if (portfolio === undefined) {
      throw new Error('Paper portfolio disappeared after transaction.');
    }
    return {
      status: 'recorded',
      transaction: paperTransactionRecord(recorded.transaction),
      portfolio,
    };
  }
}
