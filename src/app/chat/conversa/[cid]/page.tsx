import type { Metadata } from "next";
import { authService } from "@/server/auth/service";
import { staffDirectory } from "@/server/context";
import { staffPageGuard } from "@/server/admin/page-guard";
import { PageHeader } from "@/components/PageHeader";
import { ChatRoom } from "../../ChatRoom";

export const metadata: Metadata = { title: "Conversa (equipe)", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Visão da equipe de uma conversa. Papel conferido no servidor; a API confere cada ação. */
export default async function StaffConversationPage({ params }: { params: Promise<{ cid: string }> }) {
  await staffPageGuard("support.queue");
  const agents = await Promise.all((await staffDirectory().withPermission("support.queue")).map(async (m) => ({ id: m.userId, name: (await authService().getProfile(m.userId))?.name ?? "—" })));
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <PageHeader title="Conversa" subtitle="Central de atendimento" />
      <ChatRoom conversationId={(await params).cid} agents={agents} />
    </div>
  );
}
