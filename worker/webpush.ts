/**
 * Web Push (RFC 8030) sans dépendance, en WebCrypto : authentification VAPID (RFC 8292) et
 * chiffrement du message en aes128gcm (RFC 8291). Les navigateurs (Safari sur iPhone pour une
 * PWA installée, Chrome, Firefox) ne remettent que des messages chiffrés pour leur abonnement.
 */

/** Abonnement tel que le renvoie `PushManager.subscribe()` côté navigateur. */
export type PushSubscriptionKeys = { endpoint: string; p256dh: string; auth: string };

/** Ce que le service worker (public/push-sw.js) affiche. */
export type PushMessage = { title: string; body: string; url?: string; tag?: string };

/** ok : remis au service de push ; gone : abonnement expiré ou révoqué, à oublier. */
export type PushResult = "ok" | "gone" | "error";

export type PushSender = { send(subscription: PushSubscriptionKeys, message: PushMessage): Promise<PushResult> };

export type VapidKeys = {
  /** Clé publique P-256 non compressée (65 octets) en base64url : `applicationServerKey` du navigateur. */
  publicKey: string;
  /** Scalaire privé (32 octets) en base64url. */
  privateKey: string;
};

const enc = new TextEncoder();

/** CryptoKeyPair (absent des types Node utilisés par les tests). */
type KeyPair = { publicKey: CryptoKey; privateKey: CryptoKey };

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(input: string): Uint8Array<ArrayBuffer> {
  const s = input.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** JWK d'une clé P-256 à partir de sa forme non compressée (0x04 ‖ x ‖ y) et, si fourni, de son scalaire. */
function p256Jwk(publicKey: Uint8Array, d?: string) {
  if (publicKey.length !== 65 || publicKey[0] !== 4) throw new Error("clé P-256 non compressée attendue");
  return {
    kty: "EC",
    crv: "P-256",
    x: b64urlEncode(publicKey.slice(1, 33)),
    y: b64urlEncode(publicKey.slice(33, 65)),
    ...(d ? { d } : {}),
    ext: true,
  };
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** Paire de clés VAPID neuve : une fois pour toutes par installation (voir README). */
export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as KeyPair;
  const raw = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const jwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as { d?: string };
  return { publicKey: b64urlEncode(raw), privateKey: jwk.d! };
}

/** En-tête Authorization VAPID : JWT ES256 signé pour l'origine du service de push. */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()) {
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64urlEncode(
    enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })),
  );
  const key = await crypto.subtle.importKey(
    "jwk",
    p256Jwk(b64urlDecode(keys.publicKey), keys.privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  // WebCrypto signe au format r ‖ s (64 octets), celui qu'attend JWS.
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64urlEncode(new Uint8Array(signature))}, k=${keys.publicKey}`;
}

/**
 * Chiffre `plaintext` pour l'abonnement (RFC 8291, un seul enregistrement aes128gcm).
 * `ephemeral` et `salt` ne servent qu'aux tests (vecteur de la RFC) ; sinon tirés au hasard.
 */
export async function encryptPayload(
  subscription: Pick<PushSubscriptionKeys, "p256dh" | "auth">,
  plaintext: Uint8Array,
  test?: { ephemeral: { publicKey: string; privateKey: string }; salt: string },
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = b64urlDecode(subscription.p256dh);
  const authSecret = b64urlDecode(subscription.auth);
  const salt = test ? b64urlDecode(test.salt) : crypto.getRandomValues(new Uint8Array(16));

  let asPrivate: CryptoKey;
  let asPublic: Uint8Array;
  if (test) {
    asPublic = b64urlDecode(test.ephemeral.publicKey);
    asPrivate = await crypto.subtle.importKey("jwk", p256Jwk(asPublic, test.ephemeral.privateKey), { name: "ECDH", namedCurve: "P-256" }, false, [
      "deriveBits",
    ]);
  } else {
    const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as KeyPair;
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  }
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  // Les types Workers nomment ce champ `$public` (mot réservé) ; le runtime, comme le standard, lit `public`.
  const ecdh = { name: "ECDH", public: uaKey } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0];
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(ecdh, asPrivate, 256));

  const keyInfo = concat(enc.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // 0x02 : délimiteur du dernier (et seul) enregistrement, sans bourrage.
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(plaintext, new Uint8Array([2]))));

  // En-tête : sel (16) ‖ taille d'enregistrement 4096 (uint32) ‖ longueur de keyid (65) ‖ clé publique éphémère.
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  return concat(header, asPublic, ciphertext);
}

/** Envoi via les services de push (Apple, Google, Mozilla) avec les clés VAPID du Worker. */
export function webPush(keys: VapidKeys, subject: string): PushSender {
  return {
    async send(subscription, message) {
      try {
        const body = await encryptPayload(subscription, enc.encode(JSON.stringify(message)));
        const res = await fetch(subscription.endpoint, {
          method: "POST",
          headers: {
            authorization: await vapidAuthorization(subscription.endpoint, keys, subject),
            "content-encoding": "aes128gcm",
            "content-type": "application/octet-stream",
            // Téléphone éteint : le service garde le message une journée.
            ttl: "86400",
            urgency: "normal",
          },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) return "ok";
        // 404 / 410 : l'abonnement n'existe plus (app désinstallée, notifications coupées).
        if (res.status === 404 || res.status === 410) return "gone";
        console.error(`push refusé (${res.status}) : ${await res.text().catch(() => "")}`);
        return "error";
      } catch (err) {
        console.error("push en échec", err);
        return "error";
      }
    },
  };
}

/** Contact transmis aux services de push dans le JWT VAPID (Apple l'exige). */
const DEFAULT_SUBJECT = "https://github.com/ugho49/nolio-app-budget";

/** Expéditeur configuré par les secrets VAPID du Worker ; null tant qu'ils ne sont pas définis. */
export function webPushFromEnv(env: { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string }) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  return webPush({ publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY }, env.VAPID_SUBJECT || DEFAULT_SUBJECT);
}
