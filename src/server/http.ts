import { NextResponse, type NextRequest } from "next/server";
import { AUTH_POLICY } from "./auth/policy";
import { appEnv } from "./auth/otp-adapter";

/** IP do cliente (primeiro de x-forwarded-for, como entregue pela Vercel). Só para rate limit. */
export function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/** Proteção CSRF para métodos que alteram estado: Origin precisa ser do próprio site. */
export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

/** Desenvolvimento/testes: falha alto se uma Promise esquecida (sem await) for parar na resposta. */
function assertNoPromise(v: unknown, depth = 0): void {
  if (!v || typeof v !== "object" || depth > 6) return;
  if (typeof (v as { then?: unknown }).then === "function") throw new Error("Promise sem await na resposta JSON");
  for (const x of Array.isArray(v) ? v : Object.values(v as object)) assertNoPromise(x, depth + 1);
}

export function json(body: unknown, status = 200) {
  if (appEnv() !== "production") assertNoPromise(body);
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function readJson<T>(req: NextRequest, maxBytes = 8_192): Promise<T | null> {
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: NextResponse, token: string) {
  res.cookies.set(AUTH_POLICY.session.cookieName, token, {
    httpOnly: true,
    secure: appEnv() !== "development",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(AUTH_POLICY.session.idleTtlMs / 1000),
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(AUTH_POLICY.session.cookieName, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  res.cookies.set("jt_mfa", "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
}

export function sessionToken(req: NextRequest): string | undefined {
  return req.cookies.get(AUTH_POLICY.session.cookieName)?.value;
}
