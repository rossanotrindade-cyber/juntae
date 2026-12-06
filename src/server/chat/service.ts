/**
 * Atendimento do Bolão do Dia (MOCK de canal, Fase D/E). Fila única: conversa nasce "aguardando";
 * um atendente assume com operação atômica (um único vencedor); transferências e encerramento ficam
 * na trilha. Só cadastro verificado abre conversa. Anexos são imagens privadas, visíveis só aos
 * participantes.
 *
 * A lógica é uma só; o armazenamento é em memória (dev) ou Postgres (chat/repo.ts). Toda mudança de
 * estado de uma conversa roda dentro de repo.locked(id), que no banco é uma transação com
 * SELECT … FOR UPDATE na conversa: dois atendentes nunca assumem a mesma conversa.
 */
import { sniffImageMime } from "@/server/scanner/ocr-mock";
import { MemoryChatRepo, type ChatRepo } from "./repo";

export type ConversationState = "aguardando" | "em_atendimento" | "encerrado";
export const STATE_LABEL: Record<ConversationState, string> = { aguardando: "Aguardando", em_atendimento: "Em atendimento", encerrado: "Encerrado" };

export interface Conversation {
  id: string; userId: string; userName: string; poolId: string;
  state: ConversationState; agentId: string | null;
  createdAt: number; claimedAt: number | null; firstResponseAt: number | null; closedAt: number | null;
  unreadForUser: number; unreadForAgent: number;
}
export interface Message { id: string; conversationId: string; author: "user" | "agent" | "system"; authorId: string | null; text: string; attachmentId: string | null; at: number }
export interface Attachment { id: string; conversationId: string; mime: string; bytes: Uint8Array; size: number; uploadedBy: string; at: number }
export interface QueueEvent { conversationId: string; kind: "aberta" | "assumida" | "transferida" | "encerrada"; actorId: string; toAgentId?: string; at: number }

export interface Actor { userId: string; agent: boolean; supervisor: boolean }

export const MAX_MESSAGE = 2000;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

type Fail = { ok: false; code: string; message: string; status: number };
const fail = (code: string, message: string, status = 400): Fail => ({ ok: false, code, message, status });

/** Texto puro: remove caracteres de controle. A interface sempre renderiza como texto (sem HTML). */
export function cleanText(s: unknown): string {
  return String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

/** Dono vê a sua; atendente vê fila aguardando e as atribuídas a ele; supervisor vê todas. */
export function canView(c: Conversation, a: Actor): boolean {
  return c.userId === a.userId || a.supervisor || (a.agent && (c.state === "aguardando" || c.agentId === a.userId));
}
/**
 * Conteúdo completo (mensagens e anexos): dono, atendente RESPONSÁVEL ou supervisor. Na fila, o atendente
 * vê só o necessário para assumir (nome, bolão, horário) — protocolo de segurança §13.
 */
export function canReadContent(c: Conversation, a: Actor): boolean {
  return c.userId === a.userId || a.supervisor || (a.agent && c.agentId === a.userId);
}
function canWrite(c: Conversation, a: Actor): boolean {
  if (c.state === "encerrado") return false;
  return c.userId === a.userId || (a.agent && c.agentId === a.userId);
}

export class ChatService {
  readonly repo: ChatRepo;
  constructor(private clock: () => number = () => Date.now(), repo?: ChatRepo) {
    this.repo = repo ?? new MemoryChatRepo();
  }

  async open(user: { id: string; name: string }, poolId: string, greeting: string, outOfHours: string | null): Promise<Conversation> {
    return this.repo.locked(`open:${user.id}:${poolId}`, async (r) => {
      const existing = await r.findOpen(user.id, poolId);
      if (existing) return existing;
      const now = this.clock();
      const c = await r.insertConversation({ userId: user.id, userName: user.name, poolId, state: "aguardando", agentId: null, createdAt: now, claimedAt: null, firstResponseAt: null, closedAt: null, unreadForUser: 0, unreadForAgent: 0 });
      await r.insertMessage({ conversationId: c.id, author: "system", authorId: null, text: greeting, attachmentId: null, at: now });
      if (outOfHours) await r.insertMessage({ conversationId: c.id, author: "system", authorId: null, text: outOfHours, attachmentId: null, at: now });
      await r.insertEvent({ conversationId: c.id, kind: "aberta", actorId: user.id, at: now });
      return c;
    });
  }

  get(id: string) { return this.repo.getConversation(id); }
  canView(c: Conversation, a: Actor) { return canView(c, a); }

  listForUser(userId: string) { return this.repo.listForUser(userId); }
  queue(a: Actor) { return this.repo.queue(a.supervisor ? null : a.userId); }

  /** Mensagens da conversa; zera o contador de não lidas de quem está lendo. */
  async messagesOf(c: Conversation, a: Actor) {
    if (!canReadContent(c, a)) return [];
    if (c.userId === a.userId && c.unreadForUser) await this.repo.resetUnread(c.id, "user");
    else if (c.agentId === a.userId && c.unreadForAgent) await this.repo.resetUnread(c.id, "agent");
    return this.repo.messagesOf(c.id);
  }

  async claim(id: string, a: Actor): Promise<{ ok: true; conversation: Conversation } | Fail> {
    if (!a.agent) return fail("forbidden", "Sem permissão", 403);
    return this.repo.locked(id, async (r) => {
      const c = await r.getConversation(id, true);
      if (!c) return fail("not_found", "Conversa não encontrada", 404);
      if (c.state !== "aguardando") return fail("already_claimed", "Outro atendente já assumiu esta conversa", 409);
      const now = this.clock();
      c.state = "em_atendimento"; c.agentId = a.userId; c.claimedAt = now;
      await r.saveConversation(c);
      await r.insertEvent({ conversationId: c.id, kind: "assumida", actorId: a.userId, at: now });
      await r.insertMessage({ conversationId: c.id, author: "system", authorId: null, text: "Um atendente assumiu a conversa.", attachmentId: null, at: now });
      return { ok: true as const, conversation: c };
    });
  }

  async post(id: string, a: Actor, text: unknown, attachmentId: string | null = null): Promise<{ ok: true; message: Message } | Fail> {
    const t = cleanText(text);
    return this.repo.locked(id, async (r) => {
      const c = await r.getConversation(id, true);
      if (!c || !canView(c, a)) return fail("not_found", "Conversa não encontrada", 404);
      if (!canWrite(c, a)) return fail(c.state === "encerrado" ? "closed" : "forbidden", c.state === "encerrado" ? "Conversa encerrada" : "Assuma a conversa para responder", c.state === "encerrado" ? 409 : 403);
      if (!t && !attachmentId) return fail("empty", "Escreva uma mensagem");
      if (t.length > MAX_MESSAGE) return fail("too_long", `Mensagens de até ${MAX_MESSAGE} caracteres`);
      const isUser = c.userId === a.userId;
      const m = await r.insertMessage({ conversationId: c.id, author: isUser ? "user" : "agent", authorId: a.userId, text: t, attachmentId, at: this.clock() });
      if (isUser) c.unreadForAgent++; else { c.unreadForUser++; c.firstResponseAt ??= m.at; }
      await r.saveConversation(c);
      return { ok: true as const, message: m };
    });
  }

  async attach(id: string, a: Actor, bytes: Uint8Array): Promise<{ ok: true; message: Message } | Fail> {
    const c = await this.repo.getConversation(id);
    if (!c || !canView(c, a)) return fail("not_found", "Conversa não encontrada", 404);
    if (!canWrite(c, a)) return fail("forbidden", "Sem permissão para anexar", 403);
    if (bytes.length > MAX_ATTACHMENT_BYTES) return fail("too_large", "Imagem acima de 5 MB", 413);
    const mime = sniffImageMime(bytes);
    if (!mime) return fail("unsupported_type", "Envie uma imagem JPG, PNG ou WebP", 415);
    const att = await this.repo.insertAttachment({ conversationId: c.id, mime, bytes, size: bytes.length, uploadedBy: a.userId, at: this.clock() });
    return this.post(id, a, "", att.id);
  }

  async attachment(convId: string, attId: string, a: Actor): Promise<Attachment | null> {
    const c = await this.repo.getConversation(convId);
    if (!c || !canReadContent(c, a)) return null;
    const att = await this.repo.getAttachment(attId);
    if (!att || att.conversationId !== c.id) return null;
    return att;
  }

  async transfer(id: string, a: Actor, toAgentId: string, targetIsAgent: boolean): Promise<{ ok: true } | Fail> {
    return this.repo.locked(id, async (r) => {
      const c = await r.getConversation(id, true);
      if (!c) return fail("not_found", "Conversa não encontrada", 404);
      if (!(a.supervisor || (a.agent && c.agentId === a.userId))) return fail("forbidden", "Só o atendente responsável ou um supervisor transfere", 403);
      if (c.state !== "em_atendimento") return fail("invalid_state", "Só conversas em atendimento podem ser transferidas", 409);
      if (!targetIsAgent || toAgentId === c.agentId) return fail("invalid_target", "Escolha outro atendente ativo");
      const now = this.clock();
      await r.insertEvent({ conversationId: c.id, kind: "transferida", actorId: a.userId, toAgentId, at: now });
      c.agentId = toAgentId;
      await r.saveConversation(c);
      await r.insertMessage({ conversationId: c.id, author: "system", authorId: null, text: "A conversa foi transferida para outro atendente.", attachmentId: null, at: now });
      return { ok: true as const };
    });
  }

  async close(id: string, a: Actor): Promise<{ ok: true } | Fail> {
    return this.repo.locked(id, async (r) => {
      const c = await r.getConversation(id, true);
      if (!c || !canView(c, a)) return fail("not_found", "Conversa não encontrada", 404);
      if (!(c.userId === a.userId || a.supervisor || (a.agent && c.agentId === a.userId))) return fail("forbidden", "Sem permissão", 403);
      if (c.state === "encerrado") return { ok: true as const };
      const now = this.clock();
      c.state = "encerrado"; c.closedAt = now;
      await r.saveConversation(c);
      await r.insertEvent({ conversationId: c.id, kind: "encerrada", actorId: a.userId, at: now });
      await r.insertMessage({ conversationId: c.id, author: "system", authorId: null, text: "Conversa encerrada.", attachmentId: null, at: now });
      return { ok: true as const };
    });
  }

  /** Métricas da central: tamanho da fila, em atendimento e tempo médio até a primeira resposta. */
  stats() { return this.repo.stats(); }
  events() { return this.repo.events(); }
}
