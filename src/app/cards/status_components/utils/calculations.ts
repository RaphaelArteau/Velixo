export interface LineItemInput {
  id?: string;
  name?: string;
  quantity: number;
  price: string;
  discountPercentage?: string | null;
  discountAmount?: string | null;
}

export const CLOSE_DATE_OFFSET_DAYS = 15;

export function parseToCents(
  value: string | number | null | undefined
): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const raw = String(value).trim();
  if (!raw) return null;

  const match = raw.match(/^(-)?(\d+)(?:\.(\d+))?$/);
  if (!match) {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : null;
  }

  const isNegative = Boolean(match[1]);
  const whole = Number(match[2]);
  const fracRaw = match[3] ?? "";
  const firstTwo = Number((fracRaw + "00").slice(0, 2));
  const thirdDigit = fracRaw.length >= 3 ? Number(fracRaw[2]) : 0;

  let cents = whole * 100 + firstTwo;
  if (thirdDigit >= 5) {
    cents += 1;
  }

  return isNegative ? -cents : cents;
}

export function prorateCentsHalfUp(cents: number, percentage: number): number {
  if (cents >= 0) {
    return Math.floor((cents * percentage + 50) / 100);
  }
  return -Math.floor((-cents * percentage + 50) / 100);
}

export function calculateProratedLineItemCents(
  item: LineItemInput,
  percentage: number
): number {
  const unitCents = parseToCents(item.price) ?? 0;
  const proratedUnitCents = prorateCentsHalfUp(unitCents, percentage);
  const qty = Number.isFinite(item.quantity) ? item.quantity : 1;
  const subtotalCents = Math.floor(proratedUnitCents * qty + 0.5);

  const discountPct = Number(item.discountPercentage ?? 0);
  if (Number.isFinite(discountPct) && discountPct > 0) {
    const netFactor = Math.max(0, 100 - discountPct);
    return Math.floor((subtotalCents * netFactor + 50) / 100);
  }

  const fixedDiscountCents = parseToCents(item.discountAmount) ?? 0;
  if (fixedDiscountCents > 0) {
    return Math.max(0, subtotalCents - fixedDiscountCents);
  }

  return subtotalCents;
}

export function calculateEstimatedAmountCents(
  amount: string | number | null | undefined,
  lineItems: LineItemInput[] | undefined,
  percentage: number
): number | null {
  if (lineItems && lineItems.length > 0) {
    return lineItems.reduce(
      (sum, item) => sum + calculateProratedLineItemCents(item, percentage),
      0
    );
  }

  const sourceCents = parseToCents(amount);
  return sourceCents !== null ? prorateCentsHalfUp(sourceCents, percentage) : null;
}

const amountFormatter = new Intl.NumberFormat("fr-CA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function centsToAmountString(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function formatCents(cents: number): string {
  return `${amountFormatter.format(cents / 100)} $`;
}

export function addDaysUtc(
  isoDate: string | null | undefined,
  days: number
): string | null {
  if (!isoDate) return null;
  const trimmed = isoDate.trim();
  const date = /^\d+$/.test(trimmed)
    ? new Date(Number(trimmed))
    : new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
