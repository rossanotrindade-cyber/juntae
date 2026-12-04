import { redirect } from "next/navigation";
import { staffPageGuard } from "@/server/admin/page-guard";
import { allowedModules } from "@/server/admin/modules";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const s = await staffPageGuard();
  redirect(`/admin/${allowedModules(s.role)[0] ?? "dashboard"}`);
}
