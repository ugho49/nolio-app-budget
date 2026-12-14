import { Hono } from "hono";
import type { AppEnv } from "../env";
import { toInstitution } from "../repositories";
import { parseBody } from "../util";
import { assertOwnIcon } from "./icons";
import { institutionPatch } from "./validation";

export const institutionRoutes = new Hono<AppEnv>()
  .get("/", async (c) => c.json((await c.var.repos.institutions.list()).map(toInstitution)))
  /** Renomme l'établissement ou change son icône : vaut pour tous ses comptes. */
  .patch("/:id", async (c) => {
    const id = c.req.param("id");
    const patch = await parseBody(c, institutionPatch);
    await assertOwnIcon(c, patch.iconId);
    if (patch.name !== undefined) {
      const other = await c.var.repos.institutions.findByName(patch.name);
      if (other && other.id !== id) return c.json({ error: "institution_exists" }, 409);
    }
    const institution = await c.var.repos.institutions.update(id, patch);
    return institution ? c.json(toInstitution(institution)) : c.json({ error: "not_found" }, 404);
  });
