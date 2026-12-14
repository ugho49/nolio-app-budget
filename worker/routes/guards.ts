import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../env";

/** Le compte destinataire d'un virement interne doit être un compte (actif) de l'utilisateur, autre que la source. */
export async function assertOwnTransferTarget(
  c: Context<AppEnv>,
  transferAccountId: string | null | undefined,
  sourceAccountId?: string,
) {
  if (!transferAccountId) return;
  if (transferAccountId === sourceAccountId || !(await c.var.repos.accounts.exists(transferAccountId))) {
    throw new HTTPException(400, { res: Response.json({ error: "invalid_transfer_account" }, { status: 400 }) });
  }
}
