import { describe, it, expect } from "vitest";
import {
  rankEntries,
  requiredSpend,
  validateAmount,
  wibDayBounds,
} from "../../src/lib/ranking";
import { safeWebsite } from "../../src/lib/validation";
import { currency } from "../../src/lib/config";
const brand = (
  id: string,
  spend: number,
  at = "2026-09-06T01:00:00Z",
  category = "food",
  status = "active",
) => ({
  id,
  total_spend: spend,
  total_spend_reached_at: at,
  category_id: category,
  status,
});
describe("locked product rules", () => {
  it("higher cumulative spend ranks higher", () =>
    expect(
      rankEntries([
        brand("a", 500000),
        brand("b", 250000),
        brand("c", 550000),
      ]).map((b) => b.id),
    ).toEqual(["c", "a", "b"]));
  it("earlier reached total wins and exact timestamps fall back to ID", () =>
    expect(
      rankEntries([
        brand("b", 10000),
        brand("a", 10000),
        brand("c", 10000, "2026-09-05T23:00:00Z"),
      ]).map((b) => b.id),
    ).toEqual(["c", "a", "b"]));
  it("one category filter does not include other brands", () =>
    expect(
      rankEntries(
        [brand("a", 10000), brand("b", 20000, undefined, "ai")],
        "food",
      ).map((b) => b.id),
    ).toEqual(["a"]));
  it("suspended, rejected and unpaid brands excluded", () =>
    expect(
      rankEntries([
        brand("a", 10000, undefined, undefined, "suspended"),
        brand("b", 0),
        brand("c", 10000, undefined, undefined, "rejected"),
      ]),
    ).toEqual([]));
  it("WIB 23:59 still belongs to previous UTC day range", () =>
    expect(wibDayBounds(new Date("2026-09-06T16:59:59Z"))).toEqual({
      start: "2026-09-05T17:00:00.000Z",
      end: "2026-09-06T17:00:00.000Z",
    }));
  it("WIB 00:00 starts a new logical day without deleting payments", () =>
    expect(wibDayBounds(new Date("2026-09-06T17:00:00Z"))).toEqual({
      start: "2026-09-06T17:00:00.000Z",
      end: "2026-09-07T17:00:00.000Z",
    }));
  it.each([
    [9999, false],
    [10000, true],
    [10000.5, false],
    [-10000, false],
    [Infinity, false],
    [1000000001, false],
  ])("validates %s", (n, result) => expect(validateAmount(n)).toBe(result));
  it("charges only incremental spend plus minimum overtake margin", () =>
    expect(requiredSpend(300000, 500000, 2, 1)).toMatchObject({
      additional: 210000,
      required_total: 510000,
    }));
  it("close leader gap includes Rp10.000 margin", () =>
    expect(requiredSpend(510000, 520000, 2, 1).additional).toBe(20000));
  it("already achieved targets do not suggest purchase", () =>
    expect(requiredSpend(500000, 250000, 1, 3).state).toBe("achieved"));
  it("minimum custom amount stays Rp10.000", () =>
    expect(requiredSpend(0, 0, null, 1).additional).toBe(10000));
  it("formats rupiah with Indonesian grouping", () =>
    expect(currency(1500000)).toBe("Rp1.500.000"));
  it("approved stored URL is normalized without arbitrary redirect input", () =>
    expect(safeWebsite("https://www.example.com/path")).toEqual({
      url: "https://www.example.com/path",
      domain: "example.com",
    }));
  it.each([
    "javascript:alert(1)",
    "data:text/html,x",
    "ftp://example.com",
    "https://user:pass@example.com",
    "http://localhost",
  ])("rejects unsafe URL %s", (url) =>
    expect(() => safeWebsite(url)).toThrow(),
  );
});
