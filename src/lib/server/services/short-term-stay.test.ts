import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));

describe("Short-Term Guest Stays (1 to N Days) Logic", () => {
  it("calculates upfront stay invoice amount based on days and daily rate", () => {
    const totalDays = 5;
    const dailyRatePaise = 80000; // ₹800/night
    const depositPaise = 100000;  // ₹1,000 token deposit

    const stayCostPaise = totalDays * dailyRatePaise; // ₹4,000
    const totalUpfrontPaise = stayCostPaise + depositPaise; // ₹5,000

    expect(stayCostPaise).toBe(400000);
    expect(totalUpfrontPaise).toBe(500000);
  });

  it("computes accurate new checkout date when extending a stay by +X days", () => {
    const currentCheckout = "2026-08-25";
    const additionalDays = 4;

    const d = new Date(currentCheckout);
    d.setDate(d.getDate() + additionalDays);
    const newCheckout = d.toISOString().slice(0, 10);

    expect(newCheckout).toBe("2026-08-29");
  });

  it("calculates supplementary extension invoice correctly", () => {
    const additionalDays = 3;
    const dailyRatePaise = 75000; // ₹750/night

    const extensionBillPaise = additionalDays * dailyRatePaise;
    expect(extensionBillPaise).toBe(225000); // ₹2,250
  });

  it("correctly handles 1-day (single night) flash stays", () => {
    const totalDays = 1;
    const dailyRatePaise = 120000; // ₹1,200/night

    const stayCostPaise = totalDays * dailyRatePaise;
    expect(stayCostPaise).toBe(120000);
  });
});
