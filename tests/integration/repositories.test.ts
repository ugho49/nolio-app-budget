import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { createDb, schema } from "../../worker/db/client";
import { createRepositories, usersRepository, type Repositories } from "../../worker/repositories";
import { loadMonth } from "../../worker/services/months.service";
import { createRecurring, updateRecurring } from "../../worker/services/recurring.service";
import { createAccount, deleteAllDebits, updateAccount } from "../../worker/services/accounts.service";
import { refreshLoanBalances, saveLoanTerms } from "../../worker/services/loans.service";
import { remainingAfter } from "../../shared/loans";
import { addPosition, getPortfolio, refreshQuotes, savePortfolioSettings, updatePosition } from "../../worker/services/portfolio.service";
import type { QuoteSource } from "../../worker/quotes";
import type { PushSender } from "../../worker/webpush";
import { notifyUser } from "../../worker/services/push.service";
import type { PositionInput } from "../../shared/portfolio";
import { currentMonth, shiftMonth } from "../../shared/month";

// Tests contre un vrai Postgres migré (la CI en fournit un) : `DATABASE_URL=… bun run test`.
const url = process.env.DATABASE_URL;
const TZ = "Europe/Paris";

describe.skipIf(!url)("repositories (Postgres)", () => {
  const { db, client } = createDb(url ?? "");
  const userIds: string[] = [];
  let alice: Repositories;
  let bob: Repositories;
  const thisMonth = currentMonth(TZ);

  const newUser = async (name: string) => {
    const u = await usersRepository(db).upsertFromGoogle({ sub: `test-${name}-${crypto.randomUUID()}`, email: `${name}@test` });
    userIds.push(u.id);
    return createRepositories(db, u.id);
  };
  const newAccount = async (repos: Repositories) =>
    (await createAccount(repos, { name: "Courant", institution: "Banque", kind: "checking", trackDebits: true }, "2026-12-01"))!;

  beforeAll(async () => {
    alice = await newUser("alice");
    bob = await newUser("bob");
  });
  afterAll(async () => {
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await client.end();
  });

  it("isolates users: nobody reads or writes another user's data", async () => {
    const account = await newAccount(alice);
    const entry = await alice.entries.createOneOff({
      accountId: account.id,
      month: thisMonth,
      label: "Impôts",
      dayOfMonth: 15,
      amountCents: 1000,
      category: "impots",
    });
    const template = await alice.recurring.create(account.id, {
      label: "Loyer",
      dayOfMonth: 5,
      amountCents: 85000,
      category: "logement",
      startMonth: thisMonth,
    });
    expect(entry && template).toBeTruthy();

    expect((await bob.accounts.listActive()).map((a) => a.id)).not.toContain(account.id);
    expect(await bob.accounts.exists(account.id)).toBe(false);
    expect(await bob.accounts.update(account.id, { name: "Piraté" })).toBeNull();
    expect(await bob.accounts.get(account.id)).toBeNull();
    // Établissements : invisibles et inutilisables pour un autre utilisateur.
    expect((await bob.institutions.list()).map((i) => i.id)).not.toContain(account.institutionId);
    expect(await bob.institutions.get(account.institutionId)).toBeNull();
    expect(await bob.institutions.update(account.institutionId, { name: "Piraté" })).toBeNull();
    const bobAccount = await newAccount(bob);
    expect(bobAccount.institutionId).not.toBe(account.institutionId);
    expect(await bob.accounts.update(bobAccount.id, { institutionId: account.institutionId })).toBeNull();
    expect(
      await bob.accounts.create({ name: "X", institutionId: account.institutionId, kind: "checking" }, "2026-12-01"),
    ).toBeNull();
    expect(await bob.accounts.updateBalance(account.id, 1, "2026-12-01")).toBeNull();
    expect(await bob.accounts.archive(account.id)).toBe(false);
    expect(await bob.accounts.listSnapshots()).toEqual([]);
    expect(await bob.accounts.listBalanceHistory(account.id)).toEqual([]);
    expect((await bob.accounts.listForHistory()).map((a) => a.id)).not.toContain(account.id);

    expect(await bob.recurring.listForAccount(account.id)).toEqual([]);
    expect(await bob.recurring.get(template!.id)).toBeNull();
    expect(await bob.recurring.update(template!.id, { amountCents: 1 })).toBeNull();
    expect(await bob.recurring.delete(template!.id)).toBe(false);
    expect(
      await bob.recurring.create(account.id, { label: "X", dayOfMonth: 1, amountCents: 1, category: "autre", startMonth: thisMonth }),
    ).toBeNull();

    expect(await bob.entries.listForMonth(thisMonth)).toEqual([]);
    expect(await bob.entries.listUpcomingOneOffs(account.id, thisMonth)).toEqual([]);
    expect(await bob.entries.update(entry!.id, { done: true })).toBeNull();
    expect(await bob.entries.delete(entry!.id)).toBe(false);
    expect(
      await bob.entries.createOneOff({ accountId: account.id, month: thisMonth, label: "X", dayOfMonth: null, amountCents: 1, category: "autre" }),
    ).toBeNull();
    expect(await bob.entries.claimMonth([account.id], shiftMonth(thisMonth, 5))).toEqual([]);

    // Et Alice voit toujours tout, intact.
    expect((await alice.accounts.listActive()).find((a) => a.id === account.id)?.name).toBe("Courant");
    expect((await alice.entries.listForMonth(thisMonth)).map((e) => e.id)).toContain(entry!.id);
  });

  it("stops tracking without losing debits, refuses tracking on loans, and deletes all debits only once untracked", async () => {
    const dave = await newUser("dave");
    const account = await newAccount(dave);
    const template = await createRecurring(
      dave,
      account.id,
      { label: "Loyer", dayOfMonth: 5, amountCents: 85000, category: "logement", startMonth: thisMonth },
      TZ,
    );
    await dave.entries.createOneOff({ accountId: account.id, month: thisMonth, label: "Impôts", dayOfMonth: 15, amountCents: 1000, category: "impots" });
    expect((await loadMonth(dave, thisMonth, TZ)).entries.filter((e) => e.accountId === account.id)).toHaveLength(2);

    // Suivi actif : la suppression en bloc est refusée.
    expect(await deleteAllDebits(dave, account.id)).toBe("tracked");

    // Désactivé : le compte sort du mois, ses prélèvements restent.
    await updateAccount(dave, account.id, { trackDebits: false });
    expect((await loadMonth(dave, thisMonth, TZ)).accounts.map((a) => a.id)).not.toContain(account.id);
    expect(await dave.recurring.listForAccount(account.id)).toHaveLength(1);
    expect(await dave.entries.listUpcomingOneOffs(account.id, thisMonth)).toHaveLength(1);

    // Un autre utilisateur ne peut rien supprimer.
    expect(await deleteAllDebits(bob, account.id)).toBeNull();
    expect(await bob.recurring.deleteForAccount(account.id)).toBe(0);
    expect(await bob.entries.deleteForAccount(account.id)).toBe(0);
    expect(await dave.recurring.get(template!.id)).not.toBeNull();

    expect(await deleteAllDebits(dave, account.id)).toEqual({ recurring: 1, entries: 2 });
    expect(await dave.recurring.listForAccount(account.id)).toEqual([]);
    expect(await dave.entries.listUpcomingOneOffs(account.id, thisMonth)).toEqual([]);

    // Pas de suivi pour un prêt, ni à la création ni en le passant en prêt.
    const loan = await createAccount(dave, { name: "Prêt", institution: "Banque", kind: "loan", trackDebits: true }, "2026-12-01");
    expect(loan!.trackDebits).toBe(false);
    expect((await updateAccount(dave, loan!.id, { trackDebits: true }))!.trackDebits).toBe(false);
    const other = await newAccount(dave);
    expect((await updateAccount(dave, other.id, { kind: "per" }))!.trackDebits).toBe(false);
  });

  it("keeps one balance per day in an account's history, oldest first, and hides it once archived", async () => {
    const account = await newAccount(alice);
    await alice.accounts.updateBalance(account.id, 2000, "2026-11-20");
    await alice.accounts.updateBalance(account.id, 1000, "2026-10-01");
    await alice.accounts.updateBalance(account.id, 2500, "2026-11-20");
    expect(await alice.accounts.listBalanceHistory(account.id)).toEqual([
      { date: "2026-10-01", balanceCents: 1000 },
      { date: "2026-11-20", balanceCents: 2500 },
    ]);
    await alice.accounts.archive(account.id);
    expect(await alice.accounts.listBalanceHistory(account.id)).toEqual([]);
    const archived = (await alice.accounts.listForHistory()).find((a) => a.id === account.id);
    expect(archived?.archivedAt).toBeInstanceOf(Date);
  });

  it("reorders accounts without touching another user's", async () => {
    const carol = await newUser("carol");
    const a = await newAccount(carol);
    const b = await newAccount(carol);
    const c = await newAccount(carol);
    expect((await carol.accounts.listTracked()).map((x) => x.id)).toEqual([a.id, b.id, c.id]);

    await carol.accounts.reorder([c.id, a.id, b.id]);
    expect((await carol.accounts.listTracked()).map((x) => x.id)).toEqual([c.id, a.id, b.id]);

    const bobAccount = await newAccount(bob);
    const before = (await bob.accounts.listActive()).find((x) => x.id === bobAccount.id)!.position;
    await carol.accounts.reorder([bobAccount.id, b.id]);
    expect((await bob.accounts.listActive()).find((x) => x.id === bobAccount.id)!.position).toBe(before);
    expect((await carol.accounts.listActive()).find((x) => x.id === b.id)!.position).toBe(1);
  });

  it("isolates icons, copies a template's note to its month lines and resets an institution's icon", async () => {
    const icon = await alice.icons.create({ contentType: "image/webp", sizeBytes: 1234 });
    expect(alice.icons.objectKey(icon.id)).toContain(icon.id);
    expect(bob.icons.objectKey(icon.id)).not.toBe(alice.icons.objectKey(icon.id));
    expect(await alice.icons.exists(icon.id)).toBe(true);
    expect(await bob.icons.exists(icon.id)).toBe(false);
    expect(await bob.icons.get(icon.id)).toBeNull();
    expect(await bob.icons.delete(icon.id)).toBe(false);

    const account = await newAccount(alice);
    const template = await createRecurring(
      alice,
      account.id,
      { label: "Netflix", dayOfMonth: 3, amountCents: 1399, category: "abonnements" },
      TZ,
    );
    const { entries } = await loadMonth(alice, thisMonth, TZ);
    const line = entries.find((e) => e.recurringId === template!.id);
    expect(line?.note).toBeNull();
    // Le détail d'un modèle suit sur ses lignes pas encore passées.
    await updateRecurring(alice, template!.id, { note: "Abonnement Premium" }, TZ);
    const updated = (await alice.entries.listForMonth(thisMonth)).find((e) => e.id === line!.id);
    expect(updated?.note).toBe("Abonnement Premium");

    // Supprimer l'icône fait repasser l'établissement au logo deviné.
    await alice.institutions.update(account.institutionId, { iconId: icon.id });
    expect((await alice.accounts.get(account.id))?.institutionIconId).toBe(icon.id);
    expect(await alice.icons.delete(icon.id)).toBe(true);
    expect((await alice.accounts.listActive()).find((a) => a.id === account.id)?.institutionIconId).toBeNull();
  });

  it("opens months with a quarterly template only where it falls", async () => {
    const repos = await newUser("quarterly");
    const account = await newAccount(repos);
    const template = await createRecurring(
      repos,
      account.id,
      { label: "Copro", dayOfMonth: null, lastDay: true, amountCents: 30000, category: "logement", intervalMonths: 3, startMonth: thisMonth },
      TZ,
    );
    expect(template).toBeTruthy();
    const has = async (offset: number) => {
      const { entries } = await loadMonth(repos, shiftMonth(thisMonth, offset), TZ);
      return entries.some((e) => e.recurringId === template!.id && e.lastDay);
    };
    expect([await has(0), await has(1), await has(2), await has(3), await has(6)]).toEqual([true, false, false, true, true]);
    // Une seconde ouverture ne duplique rien.
    const { entries } = await loadMonth(repos, thisMonth, TZ);
    expect(entries.filter((e) => e.recurringId === template!.id)).toHaveLength(1);
  });

  it("carries undated, unchecked one-offs over to the current month", async () => {
    const repos = await newUser("carry");
    const account = await newAccount(repos);
    const past = shiftMonth(thisMonth, -2);
    const base = { accountId: account.id, month: past, amountCents: 100, category: "autre" as const };
    const undated = await repos.entries.createOneOff({ ...base, label: "Sans date", dayOfMonth: null });
    const done = await repos.entries.createOneOff({ ...base, label: "Sans date cochée", dayOfMonth: null, done: true });
    const dated = await repos.entries.createOneOff({ ...base, label: "Datée", dayOfMonth: 3 });
    const lastDay = await repos.entries.createOneOff({ ...base, label: "Fin de mois", dayOfMonth: null, lastDay: true });

    // Ouvrir un mois qui n'est pas le mois courant ne reporte rien.
    await loadMonth(repos, shiftMonth(thisMonth, 1), TZ);
    expect((await repos.entries.listForMonth(past)).map((e) => e.id)).toContain(undated!.id);

    const { entries } = await loadMonth(repos, thisMonth, TZ);
    expect(entries.map((e) => e.id)).toContain(undated!.id);
    expect((await repos.entries.listForMonth(past)).map((e) => e.id).sort()).toEqual(
      [done!.id, dated!.id, lastDay!.id].sort(),
    );
    expect((await repos.entries.listUpcomingOneOffs(account.id, thisMonth)).map((e) => e.id)).toEqual([undated!.id]);
  });

  it("handles unknown amounts: one-off not yet known, recurring amount filled in month by month", async () => {
    const repos = await newUser("unknown-amount");
    const account = await newAccount(repos);
    const oneOff = await repos.entries.createOneOff({
      accountId: account.id,
      month: thisMonth,
      label: "Régul. EDF",
      dayOfMonth: null,
      amountCents: null,
      category: "energie",
    });
    expect(oneOff).toMatchObject({ amountCents: null });
    expect(await repos.entries.update(oneOff!.id, { amountCents: 4200 })).toMatchObject({ amountCents: 4200 });

    // Péages : modèle sans montant, chaque ligne du mois le reçoit quand on le connaît.
    const template = await createRecurring(
      repos,
      account.id,
      { label: "Péages", dayOfMonth: 5, amountCents: null, category: "transport", startMonth: thisMonth },
      TZ,
    );
    expect(template).toMatchObject({ amountCents: null });
    const { entries } = await loadMonth(repos, thisMonth, TZ);
    const line = entries.find((e) => e.recurringId === template!.id)!;
    expect(line.amountCents).toBeNull();
    expect(await repos.entries.update(line.id, { amountCents: 6380 })).toMatchObject({ amountCents: 6380 });
    expect(await repos.recurring.get(template!.id)).toMatchObject({ amountCents: null });
  });

  it("recategorizes already-checked lines of the month when a template becomes a transfer", async () => {
    const repos = await newUser("transfer");
    const account = await newAccount(repos);
    const template = await createRecurring(
      repos,
      account.id,
      { label: "Revolut", dayOfMonth: 1, amountCents: 90000, category: "autre", startMonth: thisMonth },
      TZ,
    );
    const { entries } = await loadMonth(repos, thisMonth, TZ);
    const line = entries.find((e) => e.recurringId === template!.id)!;
    await repos.entries.update(line.id, { done: true });

    await updateRecurring(repos, template!.id, { category: "virement" }, TZ);
    const after = (await repos.entries.listForMonth(thisMonth)).find((e) => e.id === line.id)!;
    expect(after).toMatchObject({ category: "virement", amountCents: 90000 });
    expect(after.doneAt).not.toBeNull();

    // Les mois suivants héritent de la nouvelle catégorie.
    const next = (await loadMonth(repos, shiftMonth(thisMonth, 1), TZ)).entries.filter((e) => e.recurringId === template!.id);
    expect(next.map((e) => e.category)).toEqual(["virement"]);
  });

  it("shares an institution between accounts, case-insensitively, and moves an account to another one", async () => {
    const repos = await newUser("institutions");
    const a = (await createAccount(repos, { name: "Courant", institution: "Crédit Mutuel", kind: "checking" }, "2026-12-01"))!;
    const b = (await createAccount(repos, { name: "Commun", institution: " crédit mutuel ", kind: "joint" }, "2026-12-01"))!;
    expect(b.institutionId).toBe(a.institutionId);
    expect(b.institutionName).toBe("Crédit Mutuel");

    // L'icône et le nom de l'établissement valent pour tous ses comptes.
    const icon = await repos.icons.create({ contentType: "image/png", sizeBytes: 10 });
    await repos.institutions.update(a.institutionId, { name: "CM", iconId: icon.id });
    const views = await repos.accounts.listActive();
    expect(views.map((v) => [v.institutionName, v.institutionIconId])).toEqual([
      ["CM", icon.id],
      ["CM", icon.id],
    ]);

    const moved = (await updateAccount(repos, b.id, { institution: "Revolut" }))!;
    expect(moved.institutionId).not.toBe(a.institutionId);
    expect(moved.institutionName).toBe("Revolut");
    expect((await repos.institutions.list()).map((i) => i.name).sort()).toEqual(["CM", "Revolut"]);
  });

  it("computes a loan's remaining capital from its terms, only for the owner's loan accounts", async () => {
    const repos = await newUser("loan");
    const other = await newUser("loan-other");
    const loan = (await createAccount(repos, { name: "Prêt immo", institution: "CM", kind: "loan" }, "2026-12-01"))!;
    const checking = await newAccount(repos);
    const terms = { principalCents: 200_000_00, annualRateMilli: 3450, durationMonths: 240, startMonth: "2024-01", insuranceCents: 0, steps: [{ months: 60, paymentCents: 900_00 }] };

    // Pas sur un compte qui n'est pas un prêt, ni sur le prêt d'un autre.
    expect(await repos.loans.save(checking.id, terms)).toBeNull();
    expect(await saveLoanTerms(other, loan.id, terms, "2026-12", "2026-12-14")).toBeNull();

    expect(await saveLoanTerms(repos, loan.id, terms, "2026-12", "2026-12-14")).toMatchObject(terms);
    expect((await repos.accounts.get(loan.id))!.balanceCents).toBe(remainingAfter(terms, 36));
    expect(await other.loans.get(loan.id)).toBeNull();
    expect(await other.loans.listActive()).toEqual([]);
    expect(await other.loans.delete(loan.id)).toBe(false);

    // Le mois suivant, une échéance de plus est passée.
    await refreshLoanBalances(repos, "2027-01", "2027-01-02");
    expect((await repos.accounts.get(loan.id))!.balanceCents).toBe(remainingAfter(terms, 37));
    expect(await repos.loans.delete(loan.id)).toBe(true);
  });

  it("values a PEA at the latest quote, only for the owner's portfolio accounts", async () => {
    const repos = await newUser("pea");
    const other = await newUser("pea-other");
    const pea = (await createAccount(repos, { name: "PEA", institution: "Bourse Direct", kind: "pea" }, "2026-12-01"))!;
    const checking = await newAccount(repos);
    let price = 500_000_000;
    const calls: string[] = [];
    const source: QuoteSource = {
      async quote(symbol) {
        calls.push(symbol);
        if (symbol === "NOPE.PA") return null;
        return { symbol, priceMicros: price, previousCloseMicros: 490_000_000, currency: "EUR", at: new Date().toISOString(), name: null };
      },
      async search() {
        return [];
      },
    };
    const cw8: PositionInput = {
      name: "MSCI World",
      isin: "LU1681043599",
      symbol: "CW8.PA",
      quantityMicros: 10_000_000,
      unitCostMicros: 400_000_000,
      acquiredOn: "2022-03-14",
      priceSource: "auto",
      priceMicros: null,
    };

    // Pas sur un compte courant, ni sur le PEA d'un autre.
    expect(await addPosition(repos, source, checking.id, cw8, "2026-12-14")).toBeNull();
    expect(await addPosition(other, source, pea.id, cw8, "2026-12-14")).toBeNull();
    expect(await savePortfolioSettings(other, pea.id, { cashCents: 1, contributionsCents: null }, "2026-12-14")).toBeNull();

    const line = (await addPosition(repos, source, pea.id, cw8, "2026-12-14"))!;
    expect(line.priceMicros).toBe(500_000_000);
    await addPosition(repos, source, pea.id, { ...cw8, name: "Introuvable", symbol: "NOPE.PA" }, "2026-12-14");
    await addPosition(
      repos,
      source,
      pea.id,
      { ...cw8, name: "Fonds", symbol: null, isin: null, priceSource: "manual", priceMicros: 120_000_000, quantityMicros: 2_000_000 },
      "2026-12-14",
    );
    await savePortfolioSettings(repos, pea.id, { cashCents: 100_00, contributionsCents: 9000_00 }, "2026-12-14");
    // 10 × 500 € + 10 × 400 € (cours introuvable : prix de revient) + 2 × 120 € + 100 € de liquidités.
    expect((await repos.accounts.get(pea.id))!.balanceCents).toBe(9340_00);

    expect(await getPortfolio(other, pea.id)).toBeNull();
    expect(await other.positions.listActive()).toEqual([]);
    expect(await other.positions.delete(line.id)).toBeNull();
    expect(await updatePosition(other, source, line.id, cw8, "2026-12-14")).toBeNull();
    // Le cours d'un autre utilisateur sur le même symbole ne touche pas ses lignes.
    await other.positions.applyQuote({ symbol: "CW8.PA", priceMicros: 1, previousCloseMicros: null, currency: "EUR", at: new Date().toISOString(), name: null });
    expect((await repos.positions.get(line.id))!.priceMicros).toBe(500_000_000);

    // Cours récents : pas de nouvel appel ; une fois expirés, le nouveau cours revalorise le compte.
    calls.length = 0;
    await refreshQuotes(repos, source, "2026-12-14");
    expect(calls).toEqual([]);
    price = 550_000_000;
    const { portfolios } = await refreshQuotes(repos, source, "2026-12-15", { maxAgeMs: 0 });
    expect(calls.sort()).toEqual(["CW8.PA", "NOPE.PA"]);
    expect((await repos.accounts.get(pea.id))!.balanceCents).toBe(9840_00);
    // Valorisation renvoyée pour la notification de clôture : 10 × (550 − 490) € sur la ligne cotée.
    expect(portfolios).toMatchObject([{ accountId: pea.id, name: "PEA", totalCents: 9840_00, dayChangeCents: 600_00 }]);
    expect(portfolios[0].lastQuoteAt).toBeInstanceOf(Date);
  });

  it("keeps push subscriptions per user and forgets the ones the push service rejects", async () => {
    const alice = await newUser("push-alice");
    const bob = await newUser("push-bob");
    const sub = (n: string) => ({ endpoint: `https://push.example/${n}-${crypto.randomUUID()}`, p256dh: "BKey", auth: "secret" });
    const phone = sub("phone");
    const laptop = sub("laptop");
    await alice.pushSubscriptions.save(phone);
    await alice.pushSubscriptions.save({ ...phone, auth: "renewed" });
    await alice.pushSubscriptions.save(laptop);
    expect(await alice.pushSubscriptions.list()).toHaveLength(2);
    expect(await bob.pushSubscriptions.list()).toEqual([]);
    // Bob ne peut pas désabonner l'appareil d'Alice.
    expect(await bob.pushSubscriptions.remove(phone.endpoint)).toBe(false);

    const sent: string[] = [];
    const sender: PushSender = {
      async send(s, m) {
        sent.push(`${s.endpoint === phone.endpoint ? "phone" : "laptop"}:${m.title}`);
        return s.endpoint === laptop.endpoint ? "gone" : "ok";
      },
    };
    const result = await notifyUser(alice, sender, [
      { title: "A", body: "" },
      { title: "B", body: "" },
    ]);
    // Le portable expiré n'est essayé qu'une fois puis oublié.
    expect(result).toEqual({ sent: 2, gone: 1, failed: 0 });
    expect(sent.sort()).toEqual(["laptop:A", "phone:A", "phone:B"]);
    expect(await alice.pushSubscriptions.list()).toEqual([{ ...phone, auth: "renewed" }]);

    // Le même navigateur reconnecté avec un autre compte change de propriétaire.
    await bob.pushSubscriptions.save(phone);
    expect(await alice.pushSubscriptions.list()).toEqual([]);
    expect(await bob.pushSubscriptions.list()).toHaveLength(1);
  });
});
