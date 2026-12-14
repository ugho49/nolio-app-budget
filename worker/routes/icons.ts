import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../env";
import { MAX_ICON_BYTES } from "../../shared/icons";
import { deleteIcon, readIcon, uploadIcon } from "../services/icons.service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Refuse une icône qui n'existe pas ou appartient à un autre utilisateur. */
export async function assertOwnIcon(c: Context<AppEnv>, iconId: string | null | undefined) {
  if (!iconId) return;
  if (!(await c.var.repos.icons.exists(iconId))) {
    throw new HTTPException(400, { res: Response.json({ error: "unknown_icon" }, { status: 400 }) });
  }
}

export const iconRoutes = new Hono<AppEnv>()
  /** Corps brut = l'image (PNG, JPEG ou WebP). */
  .post("/", async (c) => {
    const declared = Number(c.req.header("content-length") ?? 0);
    if (declared > MAX_ICON_BYTES) return c.json({ error: "too_large" }, 413);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const result = await uploadIcon(c.var.repos, c.env.ICONS, bytes);
    if ("error" in result) return c.json({ error: result.error }, result.error === "too_large" ? 413 : 400);
    return c.json({ id: result.icon.id }, 201);
  })
  .get("/:id", async (c) => {
    if (!UUID_RE.test(c.req.param("id"))) return c.json({ error: "not_found" }, 404);
    const found = await readIcon(c.var.repos, c.env.ICONS, c.req.param("id"));
    if (!found) return c.json({ error: "not_found" }, 404);
    return new Response(found.body, {
      headers: {
        "content-type": found.icon.contentType,
        // Une icône ne change jamais (une nouvelle image = un nouvel id).
        "cache-control": "private, max-age=31536000, immutable",
        "content-security-policy": "default-src 'none'; sandbox",
        "x-content-type-options": "nosniff",
      },
    });
  })
  .delete("/:id", async (c) => {
    if (!UUID_RE.test(c.req.param("id"))) return c.json({ error: "not_found" }, 404);
    const deleted = await deleteIcon(c.var.repos, c.env.ICONS, c.req.param("id"));
    return deleted ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });
