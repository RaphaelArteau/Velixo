import { describe, expect, it } from "vitest";
import {
  CLOSE_DATE_OFFSET_DAYS,
  addDaysUtc,
  calculateEstimatedAmountCents,
  calculateProratedLineItemCents,
  centsToAmountString,
  formatCents,
  parseToCents,
  prorateCentsHalfUp,
} from "../src/app/cards/status_components/utils/calculations";

describe("parseToCents", () => {
  it("parses whole numbers and decimals without float drift", () => {
    expect(parseToCents("1000")).toBe(100000);
    expect(parseToCents("333.33")).toBe(33333);
    expect(parseToCents("18249.99")).toBe(1824999);
    expect(parseToCents(0)).toBe(0);
  });

  it("rounds half up on the third decimal place", () => {
    expect(parseToCents("1.005")).toBe(101);
    expect(parseToCents("999.995")).toBe(100000);
    expect(parseToCents("166.664")).toBe(16666);
    expect(parseToCents("166.665")).toBe(16667);
  });

  it("returns null for empty, null, undefined, or non-numeric values", () => {
    expect(parseToCents(null)).toBeNull();
    expect(parseToCents(undefined)).toBeNull();
    expect(parseToCents("")).toBeNull();
    expect(parseToCents("   ")).toBeNull();
    expect(parseToCents("not-a-number")).toBeNull();
  });
});

describe("prorateCentsHalfUp", () => {
  it("rounds half cents up (Deal A $333.33 and Deal C $1,999.99 at 50%)", () => {
    expect(prorateCentsHalfUp(33333, 50)).toBe(16667); // 166.665 -> 166.67
    expect(prorateCentsHalfUp(199999, 50)).toBe(100000); // 999.995 -> 1000.00
    expect(prorateCentsHalfUp(1, 50)).toBe(1); // 0.005 -> 0.01
  });

  it("handles boundary percentages (1% and 99%)", () => {
    expect(prorateCentsHalfUp(10000, 1)).toBe(100);
    expect(prorateCentsHalfUp(10000, 99)).toBe(9900);
    expect(prorateCentsHalfUp(33333, 33)).toBe(11000); // 10999.89 -> 11000
  });
});

describe("calculateProratedLineItemCents", () => {
  it("applies unit proration, quantity, and percentage discount", () => {
    expect(
      calculateProratedLineItemCents(
        { name: "Onboarding", quantity: 1, price: "2500", discountPercentage: "10" },
        50
      )
    ).toBe(112500); // 1250.00 - 10% = 1125.00
  });

  it("applies fixed discount amount when no percentage discount is set", () => {
    expect(
      calculateProratedLineItemCents(
        { name: "Support", quantity: 2, price: "500", discountAmount: "50" },
        50
      )
    ).toBe(45000); // 2 * 250.00 - 50.00 = 450.00
  });
});

describe("calculateEstimatedAmountCents", () => {
  it("matches Deal A exact line-item sum at 50% (9125.01, capturing $0.01 rounding delta)", () => {
    const dealALineItems = [
      { name: "Velixo NX — annual licence", quantity: 15, price: "1000" },
      { name: "Onboarding package", quantity: 1, price: "2500", discountPercentage: "10" },
      { name: "Training day", quantity: 3, price: "333.33" },
    ];
    expect(calculateEstimatedAmountCents("18249.99", dealALineItems, 50)).toBe(912501);
  });

  it("matches Deal C exact line-item sum at 50% (5025.00)", () => {
    const dealCLineItems = [
      { name: "Velixo NX — additional users", quantity: 7, price: "1150" },
      { name: "Premium support", quantity: 1, price: "1999.99" },
    ];
    expect(calculateEstimatedAmountCents("10049.99", dealCLineItems, 50)).toBe(502500);
  });

  it("falls back to prorated deal amount when there are no line items", () => {
    expect(calculateEstimatedAmountCents("18249.99", [], 50)).toBe(912500); // 9124.995 -> 9125.00
  });

  it("returns null when both line items and deal amount are missing", () => {
    expect(calculateEstimatedAmountCents(null, [], 50)).toBeNull();
    expect(calculateEstimatedAmountCents("", undefined, 50)).toBeNull();
  });
});

describe("formatting & close date (+15 days UTC)", () => {
  it("formats HubSpot decimal strings and display currency strings", () => {
    expect(centsToAmountString(912501)).toBe("9125.01");
    expect(centsToAmountString(502500)).toBe("5025.00");
    expect(formatCents(912501).replace(/\s+/g, " ")).toBe("9 125,01 $");
    expect(formatCents(502500).replace(/\s+/g, " ")).toBe("5 025,00 $");
  });

  it("adds 15 days in UTC across month and year boundaries", () => {
    expect(addDaysUtc("2026-12-28T00:00:00Z", CLOSE_DATE_OFFSET_DAYS)).toBe("2027-01-12");
    expect(addDaysUtc("2026-02-20", CLOSE_DATE_OFFSET_DAYS)).toBe("2026-03-07");
  });

  it("supports numeric epoch-ms strings and returns null for missing/invalid dates", () => {
    const epochMs = String(Date.UTC(2026, 11, 28));
    expect(addDaysUtc(epochMs, CLOSE_DATE_OFFSET_DAYS)).toBe("2027-01-12");
    expect(addDaysUtc(null, CLOSE_DATE_OFFSET_DAYS)).toBeNull();
    expect(addDaysUtc("invalid-date", CLOSE_DATE_OFFSET_DAYS)).toBeNull();
  });
});
