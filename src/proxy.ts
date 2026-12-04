import { NextResponse, type NextRequest } from "next/server";
import { authService } from "@/server/auth/service";
import { staffDirectory } from "@/server/context";
import { can, MODULE_PERMISSION } from "@/server/admin/staff";
import { maybeBootstrapAdmin } from "@/server/admin/bootstrap";

/**
 * Deny-by-default para a administração (§7): sessão válida + papel de equipe com a permissão do
 * módulo, conferidos no servidor antes de renderizar. A página repete a checagem (defesa em
 * profundidade) e cada ação em /api/admin confere sua própria permissão.
 */
export async function proxy(request: NextRequest) {
  const profile = await authService().peek(request.cookies.get("jt_session")?.value);
  if (profile) await maybeBootstrapAdmin(profile);
  const role = profile ? await staffDirectory().roleOf(profile.id) : null;
  const parts = request.nextUrl.pathname.split("/");
  const slug = parts[1] === "chat" ? "atendimento" : parts[2];
  const perm = slug ? MODULE_PERMISSION[slug] : undefined;
  const allowed = !!role && (slug ? !perm || can(role, perm) : true);
  if (allowed) {
    const res = NextResponse.next();
    res.headers.set("cache-control", "no-store");
    return res;
  }
  return new NextResponse(
    "<!doctype html><html lang=\"pt-BR\"><meta charset=\"utf-8\"><title>Acesso restrito</title><body style=\"font-family:system-ui;padding:24px\"><h1>403 — Acesso restrito</h1><p>Esta área exige um perfil de equipe autorizado.</p><p><a href=\"/\">Voltar ao início</a></p></body></html>",
    { status: 403, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

export const config = { matcher: ["/admin", "/admin/:path*", "/chat/conversa/:path*"] };
