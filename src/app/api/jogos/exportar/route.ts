import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { gameStore } from "@/server/context";
import { json } from "@/server/http";
import { requireUser } from "@/server/session";
import { gamesToTxt, textToPdf } from "@/server/games/export";
import type { Game } from "@/domain/games";

/** Exportação comercial TXT/PDF (Plus) dos jogos salvos na nuvem. A exportação de privacidade (JSON) é livre e feita no aparelho. */
export async function GET(req: NextRequest) {
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  if (u.profile.plan !== "plus") return u.finish(json({ error: "plus_required", message: "Exportação em TXT/PDF faz parte do Plus" }, 403));
  const format = req.nextUrl.searchParams.get("formato") === "pdf" ? "pdf" : "txt";
  const games = (await gameStore().list(u.profile.id)).map((g) => g.game).filter((g): g is Game => !!g);
  const txt = gamesToTxt(games);
  const body = format === "pdf" ? textToPdf(txt) : new TextEncoder().encode(txt);
  return u.finish(new NextResponse(body as BodyInit, {
    headers: {
      "content-type": format === "pdf" ? "application/pdf" : "text/plain; charset=utf-8",
      "content-disposition": `attachment; filename="juntae-jogos.${format}"`,
      "cache-control": "no-store",
    },
  }));
}
