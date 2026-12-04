import { NextResponse, type NextRequest } from "next/server";

/**
 * Deny-by-default para a administração (§7). Na Fase A não existe autenticação nem papéis,
 * portanto toda requisição a /admin recebe 403. Na Fase D, a decisão passa a validar sessão + papel
 * no servidor (nunca apenas na interface).
 */
export function proxy(_request: NextRequest) {
  return new NextResponse(
    "<!doctype html><html lang=\"pt-BR\"><meta charset=\"utf-8\"><title>Acesso restrito</title><body style=\"font-family:system-ui;padding:24px\"><h1>403 — Acesso restrito</h1><p>Esta área exige um perfil de equipe autorizado.</p><p><a href=\"/\">Voltar ao início</a></p></body></html>",
    { status: 403, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
