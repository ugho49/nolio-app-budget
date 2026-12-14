import { describe, expect, it } from "vitest";
import { findBrand, normalizeForMatch } from "../shared/brands";
import { sniffImageType } from "../shared/icons";

describe("brands", () => {
  it("normalizes accents and punctuation", () =>
    expect(normalizeForMatch("Caisse d'Épargne")).toBe("caisse d epargne"));

  it.each([
    ["Crédit Agricole", "creditagricole"],
    ["Caisse d'Epargne IDF", "caissedepargne"],
    ["BoursoBank", "boursobank"],
    ["Boursorama Banque", "boursobank"],
    ["Hello bank!", "hellobank"],
    ["BNP Paribas", "bnp"],
    ["La Banque Postale", "labanquepostale"],
    ["Crédit Mutuel de Bretagne", "creditmutuel"],
    ["Société Générale", "societegenerale"],
    ["Revolut", "revolut"],
    ["MAAF Vie", "maafvie"],
  ])("recognizes the bank %s", (name, id) => expect(findBrand(name, "bank")?.id).toBe(id));

  it.each([
    ["15 - Netflix", "netflix"],
    ["Orange fibre", "orange"],
    ["Sosh", "sosh"],
    ["Canal+", "canalplus"],
    ["Free Mobile", "free"],
    ["Amazon Kdo", "amazon"],
    ["Amazon Prime", "primevideo"],
    ["EDF", "edf"],
    ["Basic Fit", "basicfit"],
  ])("recognizes the merchant in %s", (label, id) => expect(findBrand(label)?.id).toBe(id));

  it.each(["Loyer", "Prime d'assurance", "Croquettes le chat", "Courses", "", "Total courses"])(
    "does not invent a brand for %s",
    (label) => expect(findBrand(label)).toBeNull(),
  );

  it("can restrict to banks", () => expect(findBrand("Orange", "bank")).toBeNull());
});

describe("icon upload sniffing", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...Array(16).fill(0)]);
  it("recognizes PNG, JPEG and WebP", () => {
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe("image/webp");
  });
  it("rejects SVG and anything else", () => {
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>"))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});
