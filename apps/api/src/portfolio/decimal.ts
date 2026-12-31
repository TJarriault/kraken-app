import { Decimal } from 'decimal.js';

export const PortfolioDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -40,
  toExpPos: 40,
});

export const portfolioRounding = {
  eurPlaces: 2,
  quantityPrecision: 'Kraken asset amount decimals',
  percentagePlaces: 4,
  mode: 'half-up',
} as const;

export function parseDecimal(value: string, field: string): InstanceType<typeof PortfolioDecimal> {
  const parsed = new PortfolioDecimal(value);
  if (!parsed.isFinite()) {
    throw new TypeError(`Invalid decimal value for ${field}`);
  }
  return parsed;
}

export function formatDecimal(
  value: InstanceType<typeof PortfolioDecimal>,
  places: number,
  rounding: Decimal.Rounding = PortfolioDecimal.ROUND_HALF_UP,
): string {
  return value.toDecimalPlaces(places, rounding).toFixed(places);
}
