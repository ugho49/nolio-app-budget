import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { and, eq, gt } from "drizzle-orm";
import { schema } from "./db/client";
import type { AppEnv } from "./env";

const SESSION_COOKIE = "nolio_session";
const OAUTH_COOKIE = "nolio_oauth";
const SESSION_DAYS = 60;

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

async function sha256(input: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return b64url(new Uint8Array(digest));
}

function isSecure(url: string) {
  return new URL(url).protocol === "https:";
}

async function createSession(c: Context<AppEnv>, userId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await c.var.db.insert(schema.sessions).values({ id: await sha256(token), userId, expiresAt });
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isSecure(c.req.url),
    sameSite: "Lax",
    path: "/",
    expires: expiresAt,
  });
}

async function upsertUser(
  db: AppEnv["Variables"]["db"],
  profile: { sub: string; email: string; name?: string | null; picture?: string | null },
) {
  const [user] = await db
    .insert(schema.users)
    .values({ googleSub: profile.sub, email: profile.email, name: profile.name ?? null, avatarUrl: profile.picture ?? null })
    .onConflictDoUpdate({
      target: schema.users.googleSub,
      set: { email: profile.email, name: profile.name ?? null, avatarUrl: profile.picture ?? null },
    })
    .returning();
  return user;
}

function emailAllowed(env: AppEnv["Bindings"], email: string) {
  const list = (env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.length === 0 || list.includes(email.toLowerCase());
}

export const authRoutes = new Hono<AppEnv>()
  .get("/google", async (c) => {
    const state = randomToken(16);
    const verifier = randomToken(32);
    const challenge = await sha256(verifier);
    const redirectUri = new URL("/api/auth/google/callback", c.req.url).toString();
    setCookie(c, OAUTH_COOKIE, `${state}.${verifier}`, {
      httpOnly: true,
      secure: isSecure(c.req.url),
      sameSite: "Lax",
      path: "/api/auth",
      maxAge: 600,
    });
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: c.env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      prompt: "select_account",
    }).toString();
    return c.redirect(url.toString());
  })
  .get("/google/callback", async (c) => {
    const [state, verifier] = (getCookie(c, OAUTH_COOKIE) ?? "").split(".");
    deleteCookie(c, OAUTH_COOKIE, { path: "/api/auth" });
    const code = c.req.query("code");
    if (!code || !state || state !== c.req.query("state")) return c.redirect("/login?error=state");

    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: c.env.GOOGLE_CLIENT_ID,
        client_secret: c.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: new URL("/api/auth/google/callback", c.req.url).toString(),
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
    if (!res.ok) return c.redirect("/login?error=google");
    const { id_token } = (await res.json()) as { id_token?: string };
    if (!id_token) return c.redirect("/login?error=google");

    // L'id_token vient directement de Google en HTTPS (échange de code côté serveur) :
    // la doc Google autorise alors à lire ses claims sans revérifier la signature.
    const claims = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(atob(id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0)),
      ),
    ) as { sub: string; email: string; email_verified: boolean; name?: string; picture?: string; aud: string; iss: string };
    if (claims.aud !== c.env.GOOGLE_CLIENT_ID || !/accounts\.google\.com$/.test(claims.iss) || !claims.email_verified) {
      return c.redirect("/login?error=google");
    }
    if (!emailAllowed(c.env, claims.email)) return c.redirect("/login?error=forbidden");

    const user = await upsertUser(c.var.db, claims);
    await createSession(c, user.id);
    return c.redirect("/");
  })
  .post("/dev-login", async (c) => {
    if (c.env.DEV_AUTH !== "true") return c.notFound();
    const user = await upsertUser(c.var.db, { sub: "dev-user", email: "dev@nolio.local", name: "Dev Nolio" });
    await createSession(c, user.id);
    return c.json({ ok: true });
  })
  .post("/logout", async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token) await c.var.db.delete(schema.sessions).where(eq(schema.sessions.id, await sha256(token)));
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  })
  .get("/config", (c) => c.json({ devAuth: c.env.DEV_AUTH === "true" }));

export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return c.json({ error: "unauthenticated" }, 401);
  const [row] = await c.var.db
    .select({ user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, await sha256(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return c.json({ error: "unauthenticated" }, 401);
  const u = row.user;
  c.set("user", { id: u.id, email: u.email, name: u.name, avatarUrl: u.avatarUrl, timeZone: u.timeZone });
  await next();
});
