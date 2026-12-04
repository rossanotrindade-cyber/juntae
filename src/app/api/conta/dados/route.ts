import { NextResponse, type NextRequest } from "next/server";
import { exportData } from "@/server/account";
import { auditLog } from "@/server/context";
import { requireUser } from "@/server/session";

/** Portabilidade (LGPD): baixa um arquivo JSON com os dados do titular guardados no servidor. */
export async function GET(req: NextRequest) {
  const u = await requireUser(req);
  if (!u.ok) return u.response;
  const data = await exportData(u.profile);
  await auditLog().record({ actor: "user:self", action: "user.data_exported", entity: "profile", entityId: u.profile.id });
  const day = new Date().toISOString().slice(0, 10);
  return u.finish(new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="juntae-meus-dados-${day}.json"`,
      "cache-control": "no-store",
    },
  }));
}
