import { describe, expect, it } from "vitest";
import { b64urlDecode, b64urlEncode, encryptPayload, generateVapidKeys, vapidAuthorization } from "../worker/webpush";
import { closingMessages } from "../worker/services/push.service";
import type { PortfolioValuation } from "../worker/services/portfolio.service";

describe("web push", () => {
  it("encrypts exactly like the RFC 8291 example", async () => {
    const body = await encryptPayload(
      { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
      new TextEncoder().encode("When I grow up, I want to be a watermelon"),
      {
        ephemeral: {
          publicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
          privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
        },
        salt: "DGv6ra1nlYgDCS1FRnbzlw",
      },
    );
    expect(b64urlEncode(body)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("signs a VAPID token for the push service's origin, verifiable with the public key", async () => {
    const keys = await generateVapidKeys();
    expect(b64urlDecode(keys.publicKey)).toHaveLength(65);
    const now = Date.UTC(2026, 11, 16, 17);
    const header = await vapidAuthorization("https://web.push.apple.com/QGx3abc", keys, "https://nolio.example", now);
    const [, jwt, k] = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(k).toBe(keys.publicKey);
    const [h, c, sig] = jwt.split(".");
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(c)))).toEqual({
      aud: "https://web.push.apple.com",
      exp: now / 1000 + 12 * 3600,
      sub: "https://nolio.example",
    });
    const pub = await crypto.subtle.importKey("raw", b64urlDecode(keys.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, b64urlDecode(sig), new TextEncoder().encode(`${h}.${c}`));
    expect(ok).toBe(true);
  });
});

describe("closing notifications", () => {
  const pea = (p: Partial<PortfolioValuation>): PortfolioValuation => ({
    accountId: "a1",
    name: "PEA",
    totalCents: 48_512_30,
    dayChangeCents: 312_40,
    dayChangePct: 0.0065,
    lastQuoteAt: new Date("2026-12-16T16:35:00Z"),
    ...p,
  });

  it("gives the new balance and the day's change, one per account", () => {
    const [up, down] = closingMessages(
      [pea({}), pea({ accountId: "a2", name: "CTO", totalCents: 1_000_00, dayChangeCents: -12_50, dayChangePct: -0.0123 })],
      "2026-12-16",
      "Europe/Paris",
    );
    expect(up).toEqual({
      title: "PEA · 48 512,30 €",
      body: "Clôture du jour : +312,40 € (+0,65 %)",
      url: "/comptes/a1",
      tag: "cloture-a1",
    });
    expect(down.body).toBe("Clôture du jour : -12,50 € (-1,23 %)");
  });

  it("stays quiet on a market holiday or without any automatic quote", () => {
    const yesterday = pea({ lastQuoteAt: new Date("2026-12-24T16:35:00Z") });
    expect(closingMessages([yesterday, pea({ lastQuoteAt: null })], "2026-12-25", "Europe/Paris")).toEqual([]);
  });

  it("falls back to a plain message when the previous close is unknown", () => {
    expect(closingMessages([pea({ dayChangeCents: 0, dayChangePct: null })], "2026-12-16", "Europe/Paris")[0].body).toBe(
      "Solde mis à jour au cours de clôture.",
    );
  });
});
