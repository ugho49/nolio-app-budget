import type { Repositories } from "../repositories";
import type { PushMessage, PushSender } from "../webpush";
import type { PortfolioValuation } from "./portfolio.service";
import { formatCents, visibleGrouping } from "../../shared/money";
import { todayIn } from "../util";

const percent = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
});

const signedCents = (cents: number) => (cents > 0 ? "+" : "") + formatCents(cents);

/**
 * Une notification par PEA / compte-titres coté aujourd'hui : nouveau solde et variation du jour.
 * Un jour férié de bourse (Noël, 1er mai…), Yahoo renvoie encore la clôture de la veille : rien à annoncer.
 */
export function closingMessages(portfolios: PortfolioValuation[], today: string, timeZone: string): PushMessage[] {
  return portfolios
    .filter((p) => p.lastQuoteAt && todayIn(timeZone, p.lastQuoteAt) === today)
    .map((p) => ({
      title: `${p.name} · ${formatCents(p.totalCents)}`,
      body:
        p.dayChangePct == null
          ? "Solde mis à jour au cours de clôture."
          : `Clôture du jour : ${signedCents(p.dayChangeCents)} (${visibleGrouping(percent.format(p.dayChangePct))})`,
      url: `/comptes/${p.accountId}`,
      // Une seule notification par compte : celle du jour remplace celle de la veille si elle est encore là.
      tag: `cloture-${p.accountId}`,
    }));
}

/** Envoie les messages à chaque appareil abonné de l'utilisateur ; oublie les abonnements expirés. */
export async function notifyUser(repos: Repositories, sender: PushSender, messages: PushMessage[]) {
  const result = { sent: 0, gone: 0, failed: 0 };
  if (messages.length === 0) return result;
  for (const subscription of await repos.pushSubscriptions.list()) {
    for (const message of messages) {
      const status = await sender.send(subscription, message);
      if (status === "gone") {
        await repos.pushSubscriptions.remove(subscription.endpoint);
        result.gone++;
        break;
      }
      if (status === "ok") result.sent++;
      else result.failed++;
    }
  }
  return result;
}
