import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { Env } from "../env";

const COOKIE_NAME = "wh_uid";
const DEV_FALLBACK_SECRET = "wh-radar-dev-only-session-secret";

function getSecret(env: Env): string {
  return env.SESSION_SECRET && env.SESSION_SECRET.length >= 16
    ? env.SESSION_SECRET
    : DEV_FALLBACK_SECRET;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function signValue(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return `${value}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifySignedValue(token: string, secret: string): Promise<string | null> {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const expected = await signValue(payload, secret);
  return timingSafeEqual(token, expected) ? payload : null;
}

export async function setSessionUserId(
  c: Context<{ Bindings: Env }>,
  userId: string,
): Promise<void> {
  const secret = getSecret(c.env);
  const signed = await signValue(userId, secret);
  const isHttps = c.req.url.startsWith("https://");

  setCookie(c, COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function getOrCreateSessionUserId(c: Context<{ Bindings: Env }>): Promise<string> {
  const secret = getSecret(c.env);
  const rawCookie = getCookie(c, COOKIE_NAME);

  if (rawCookie) {
    const verified = await verifySignedValue(rawCookie, secret);
    if (verified) return verified;
  }

  const userId = crypto.randomUUID();
  await setSessionUserId(c, userId);
  return userId;
}

export function verifyWebhookSecret(provided: string | undefined, expected: string | undefined): boolean {
  if (!expected) return true; // В dev без секрета не блокируем
  if (!provided) return false;
  return timingSafeEqual(provided, expected);
}
