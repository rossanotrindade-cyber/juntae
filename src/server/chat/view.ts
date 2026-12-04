import type { Conversation, Message } from "./service";
import { STATE_LABEL } from "./service";
import { poolStore } from "@/server/context";

export const convView = async (c: Conversation, forAgent: boolean) => ({
  id: c.id, poolId: c.poolId, poolTitle: (await poolStore().get(c.poolId, true))?.title ?? c.poolId,
  state: c.state, stateLabel: STATE_LABEL[c.state], createdAt: new Date(c.createdAt).toISOString(),
  assigned: !!c.agentId, unread: forAgent ? c.unreadForAgent : c.unreadForUser,
  ...(forAgent ? { userName: c.userName, agentId: c.agentId } : {}),
});

export const msgView = (m: Message, viewerId: string) => ({
  id: m.id, author: m.author, mine: m.authorId === viewerId, text: m.text, at: new Date(m.at).toISOString(),
  attachment: m.attachmentId ? `/api/chat/${m.conversationId}/anexos/${m.attachmentId}` : null,
});
