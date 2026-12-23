import { describe, it, expect } from "vitest";
import { checkPayment, entryDate, invoiceFromPayments, isPackagePlan, packageDescription, repeatPaymentProblem } from "./invoice-payment";
import { PLAN_INVOICE_AMOUNTS } from "./subscription";

describe("isPackagePlan", () => {
  it("accepts the four priced plans only", () => {
    expect(isPackagePlan("THREE_MONTHS")).toBe(true);
    expect(isPackagePlan("CUSTOM")).toBe(false);
    expect(isPackagePlan("nonsense")).toBe(false);
  });
});

describe("checkPayment", () => {
  it("accepts the full fee after discount, or less for a part payment", () => {
    expect(checkPayment({ plan: "THREE_MONTHS", discount: 0, amount: 13680 })).toBeNull();
    expect(checkPayment({ plan: "THREE_MONTHS", discount: 2000, amount: 11680 })).toBeNull();
    expect(checkPayment({ plan: "THREE_MONTHS", discount: 0, amount: 5000 })).toBeNull();
  });

  it("takes any discount amount, not just round steps", () => {
    expect(checkPayment({ plan: "SIX_MONTHS", discount: 5760, amount: 20160 })).toBeNull();
  });

  it("refuses an overpayment, no payment and a bad discount", () => {
    expect(checkPayment({ plan: "THREE_MONTHS", discount: 2000, amount: 13680 })).not.toBeNull();
    expect(checkPayment({ plan: "THREE_MONTHS", discount: 0, amount: 0 })).not.toBeNull();
    expect(checkPayment({ plan: "THREE_MONTHS", discount: -1, amount: 100 })).not.toBeNull();
    expect(checkPayment({ plan: "THREE_MONTHS", discount: PLAN_INVOICE_AMOUNTS.THREE_MONTHS, amount: 100 })).not.toBeNull();
  });
});

describe("invoiceFromPayments", () => {
  it("one fully paid package makes a paid invoice with the GST split", () => {
    const r = invoiceFromPayments([{ plan: "THREE_MONTHS", discount: 2000, amount: 11680 }]);
    expect(r).toMatchObject({ ok: true, gross: 13680, discount: 2000, total: 11680, received: 11680, balance: 0, status: "PAID" });
    if (r.ok) {
      expect(r.amountWithoutGst).toBeCloseTo(9898.31, 2);
      expect(r.cgstAmount).toBeCloseTo(890.85, 2);
    }
  });

  it("a year paid at once and split over two instruments is one invoice", () => {
    const r = invoiceFromPayments([
      { plan: "SIX_MONTHS", discount: 5760, amount: 20160 },
      { plan: "SIX_MONTHS", discount: 5760, amount: 20160 },
    ]);
    expect(r).toMatchObject({ ok: true, gross: 51840, discount: 11520, total: 40320, received: 40320, balance: 0, status: "PAID" });
  });

  it("payments short of the fee leave a balance and a partial invoice", () => {
    expect(invoiceFromPayments([{ plan: "THREE_MONTHS", discount: 0, amount: 5000 }])).toMatchObject({ ok: true, total: 13680, balance: 8680, status: "PARTIAL" });
  });

  it("refuses no payments", () => {
    expect(invoiceFromPayments([])).toMatchObject({ ok: false });
  });
});

describe("package helpers", () => {
  it("describes the line with the instrument and class count", () => {
    expect(packageDescription("Guitar", "THREE_MONTHS")).toBe("Guitar - 24 classes");
    expect(packageDescription("Drums", "ONE_MONTH")).toBe("Drums - 8 classes");
  });
});

describe("entryDate", () => {
  const now = new Date("2026-12-23T20:00:00Z"); // already 24 Dec in India

  it("keeps the time for today in India and stores an earlier day as that date", () => {
    expect(entryDate("2026-12-24", now)).toEqual(now);
    expect(entryDate("2026-12-20", now)).toEqual(new Date("2026-12-20"));
  });

  it("refuses a missing, impossible or future date", () => {
    expect(entryDate("", now)).toBeNull();
    expect(entryDate("2026-02-30", now)).toBeNull();
    expect(entryDate("2026-12-25", now)).toBeNull();
  });
});

describe("repeatPaymentProblem", () => {
  const paid = (date: string, status: string) => ({ paidDate: new Date(date), invoice: { invoiceNumber: "INV-0001", status } });
  const day = new Date("2026-12-23");

  it("allows a first payment, a renewal after a settled invoice, and a redo of a cancelled one", () => {
    expect(repeatPaymentProblem([], day)).toBeNull();
    expect(repeatPaymentProblem([paid("2026-08-01", "PAID")], day)).toBeNull();
    expect(repeatPaymentProblem([paid("2026-12-23", "CANCELLED")], day)).toBeNull();
  });

  it("refuses while the earlier payment is not invoiced or its invoice has a balance", () => {
    expect(repeatPaymentProblem([{ paidDate: new Date("2026-12-01"), invoice: null }], day)).toMatch(/Raise its invoice/);
    expect(repeatPaymentProblem([paid("2026-12-01", "PARTIAL")], day)).toMatch(/INV-0001/);
  });

  it("refuses the same package twice on one day", () => {
    expect(repeatPaymentProblem([paid("2026-12-23", "PAID")], day)).toMatch(/this date/);
  });
});
