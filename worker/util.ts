import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";

export async function parseBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  const body = await c.req.json().catch(() => null);
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HTTPException(400, {
      res: Response.json({ error: "invalid_body", issues: result.error.issues }, { status: 400 }),
    });
  }
  return result.data;
}

/** Date du jour "YYYY-MM-DD" dans le fuseau de l'utilisateur. */
export function todayIn(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
