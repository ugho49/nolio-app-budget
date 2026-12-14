import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { createDb, schema } from "../../worker/db/client";
import { createRepositories, usersRepository, type Repositories } from "../../worker/repositories";
import { loadMonth } from "../../worker/services/months.service";
import { createRecurring, updateRecurring } from "../../worker/services/recurring.service";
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
  const newAccount = (repos: Repositories) =>
    repos.accounts.create({ name: "Courant", institution: "Banque", kind: "checking", trackDebits: true }, "2026-12-01");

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
    expect(await bob.accounts.updateBalance(account.id, 1, "2026-12-01")).toBeNull();
    expect(await bob.accounts.archive(account.id)).toBe(false);
    expect(await bob.accounts.listSnapshots()).toEqual([]);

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

  it("isolates icons and copies a template's icon to its month lines", async () => {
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
      { label: "Netflix", dayOfMonth: 3, amountCents: 1399, category: "abonnements", iconId: icon.id },
      TZ,
    );
    expect(template?.iconId).toBe(icon.id);
    const { entries } = await loadMonth(alice, thisMonth, TZ);
    const line = entries.find((e) => e.recurringId === template!.id);
    expect(line?.iconId).toBe(icon.id);
    expect(line?.note).toBeNull();
    // Le détail d'un modèle suit sur ses lignes pas encore passées.
    await updateRecurring(alice, template!.id, { note: "Abonnement Premium" }, TZ);
    const updated = (await alice.entries.listForMonth(thisMonth)).find((e) => e.id === line!.id);
    expect(updated?.note).toBe("Abonnement Premium");

    // Supprimer l'icône fait repasser comptes, modèles et lignes à l'icône automatique.
    await alice.accounts.update(account.id, { iconId: icon.id });
    expect(await alice.icons.delete(icon.id)).toBe(true);
    expect((await alice.recurring.get(template!.id))?.iconId).toBeNull();
    expect((await alice.accounts.listActive()).find((a) => a.id === account.id)?.iconId).toBeNull();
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

  it("copies a transfer's target account and reclassifies already-checked lines of the month", async () => {
    const repos = await newUser("transfer");
    const source = await newAccount(repos);
    const target = await newAccount(repos);
    const template = await createRecurring(
      repos,
      source.id,
      { label: "Revolut", dayOfMonth: 1, amountCents: 90000, category: "autre", startMonth: thisMonth },
      TZ,
    );
    const { entries } = await loadMonth(repos, thisMonth, TZ);
    const line = entries.find((e) => e.recurringId === template!.id)!;
    await repos.entries.update(line.id, { done: true });

    await updateRecurring(repos, template!.id, { category: "virement", transferAccountId: target.id }, TZ);
    const after = (await repos.entries.listForMonth(thisMonth)).find((e) => e.id === line.id)!;
    expect(after).toMatchObject({ category: "virement", transferAccountId: target.id, amountCents: 90000 });
    expect(after.doneAt).not.toBeNull();

    // Le mois suivant hérite du compte destinataire.
    const next = shiftMonth(thisMonth, 1);
    const nextEntries = (await loadMonth(repos, next, TZ)).entries.filter((e) => e.recurringId === template!.id);
    expect(nextEntries.map((e) => e.transferAccountId)).toEqual([target.id]);

    // Supprimer le compte destinataire remet la destination à null.
    await db.delete(schema.accounts).where(inArray(schema.accounts.id, [target.id]));
    expect((await repos.recurring.get(template!.id))!.transferAccountId).toBeNull();
  });
});
