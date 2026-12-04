/**
 * Atendimento do Bolão do Dia (MOCK, Fase D). Fila única: conversa nasce "aguardando"; um atendente
 * assume com operação atômica (um único vencedor); transferências e encerramento ficam na trilha.
 * Só cadastro verificado abre conversa. Anexos são imagens privadas, visíveis só aos participantes.
 *
 * Em memória, cada operação é síncrona e, portanto, atômica no processo. No Supabase, a mesma regra
 * vive na função claim_conversation (UPDATE … WHERE state = 'aguardando' RETURNING).
 */
import { sniffImageMime } from "@/server/scanner/ocr-mock";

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

export class ChatService {
  private conversations = new Map<string, Conversation>();
  private messages: Message[] = [];
  private attachments = new Map<string, Attachment>();
  readonly events: QueueEvent[] = [];
  private seq = 0;
  constructor(private clock: () => number = () => Date.now()) {}

  private id(prefix: string) { return `${prefix}${(++this.seq).toString(36)}${Math.random().toString(36).slice(2, 8)}`; }

  open(user: { id: string; name: string }, poolId: string, greeting: string, outOfHours: string | null): Conversation {
    const existing = [...this.conversations.values()].find((c) => c.userId === user.id && c.poolId === poolId && c.state !== "encerrado");
    if (existing) return existing;
    const now = this.clock();
    const c: Conversation = { id: this.id("c"), userId: user.id, userName: user.name, poolId, state: "aguardando", agentId: null, createdAt: now, claimedAt: null, firstResponseAt: null, closedAt: null, unreadForUser: 0, unreadForAgent: 0 };
    this.conversations.set(c.id, c);
    this.system(c, greeting);
    if (outOfHours) this.system(c, outOfHours);
    this.events.push({ conversationId: c.id, kind: "aberta", actorId: user.id, at: now });
    return c;
  }

  private system(c: Conversation, text: string) {
    this.messages.push({ id: this.id("m"), conversationId: c.id, author: "system", authorId: null, text, attachmentId: null, at: this.clock() });
  }

  get(id: string) { return this.conversations.get(id); }

  /** Dono vê a sua; atendente vê fila aguardando e as atribuídas a ele; supervisor vê todas. */
  canView(c: Conversation, a: Actor): boolean {
    return c.userId === a.userId || a.supervisor || (a.agent && (c.state === "aguardando" || c.agentId === a.userId));
  }
  private canWrite(c: Conversation, a: Actor): boolean {
    if (c.state === "encerrado") return false;
    return c.userId === a.userId || (a.agent && c.agentId === a.userId);
  }

  listForUser(userId: string) { return [...this.conversations.values()].filter((c) => c.userId === userId).sort((a, b) => b.createdAt - a.createdAt); }
  queue(a: Actor) {
    return [...this.conversations.values()].filter((c) => a.supervisor || c.state === "aguardando" || c.agentId === a.userId).sort((x, y) => x.createdAt - y.createdAt);
  }
  messagesOf(c: Conversation, a: Actor) {
    if (c.userId === a.userId) c.unreadForUser = 0; else if (c.agentId === a.userId) c.unreadForAgent = 0;
    return this.messages.filter((m) => m.conversationId === c.id);
  }

  claim(id: string, a: Actor): { ok: true; conversation: Conversation } | Fail {
    const c = this.conversations.get(id);
    if (!c) return fail("not_found", "Conversa não encontrada", 404);
    if (!a.agent) return fail("forbidden", "Sem permissão", 403);
    if (c.state !== "aguardando") return fail("already_claimed", "Outro atendente já assumiu esta conversa", 409);
    c.state = "em_atendimento"; c.agentId = a.userId; c.claimedAt = this.clock();
    this.events.push({ conversationId: c.id, kind: "assumida", actorId: a.userId, at: c.claimedAt });
    this.system(c, "Um atendente assumiu a conversa.");
    return { ok: true, conversation: c };
  }

  post(id: string, a: Actor, text: unknown, attachmentId: string | null = null): { ok: true; message: Message } | Fail {
    const c = this.conversations.get(id);
    if (!c || !this.canView(c, a)) return fail("not_found", "Conversa não encontrada", 404);
    if (!this.canWrite(c, a)) return fail(c.state === "encerrado" ? "closed" : "forbidden", c.state === "encerrado" ? "Conversa encerrada" : "Assuma a conversa para responder", c.state === "encerrado" ? 409 : 403);
    const t = cleanText(text);
    if (!t && !attachmentId) return fail("empty", "Escreva uma mensagem");
    if (t.length > MAX_MESSAGE) return fail("too_long", `Mensagens de até ${MAX_MESSAGE} caracteres`);
    const isUser = c.userId === a.userId;
    const m: Message = { id: this.id("m"), conversationId: c.id, author: isUser ? "user" : "agent", authorId: a.userId, text: t, attachmentId, at: this.clock() };
    this.messages.push(m);
    if (isUser) c.unreadForAgent++; else { c.unreadForUser++; c.firstResponseAt ??= m.at; }
    return { ok: true, message: m };
  }

  attach(id: string, a: Actor, bytes: Uint8Array): { ok: true; message: Message } | Fail {
    const c = this.conversations.get(id);
    if (!c || !this.canView(c, a)) return fail("not_found", "Conversa não encontrada", 404);
    if (!this.canWrite(c, a)) return fail("forbidden", "Sem permissão para anexar", 403);
    if (bytes.length > MAX_ATTACHMENT_BYTES) return fail("too_large", "Imagem acima de 5 MB", 413);
    const mime = sniffImageMime(bytes);
    if (!mime) return fail("unsupported_type", "Envie uma imagem JPG, PNG ou WebP", 415);
    const att: Attachment = { id: this.id("a"), conversationId: c.id, mime, bytes, size: bytes.length, uploadedBy: a.userId, at: this.clock() };
    this.attachments.set(att.id, att);
    return this.post(id, a, "", att.id);
  }

  attachment(convId: string, attId: string, a: Actor): Attachment | null {
    const c = this.conversations.get(convId);
    const att = this.attachments.get(attId);
    if (!c || !att || att.conversationId !== c.id || !this.canView(c, a)) return null;
    return att;
  }

  transfer(id: string, a: Actor, toAgentId: string, targetIsAgent: boolean): { ok: true } | Fail {
    const c = this.conversations.get(id);
    if (!c) return fail("not_found", "Conversa não encontrada", 404);
    if (!(a.supervisor || (a.agent && c.agentId === a.userId))) return fail("forbidden", "Só o atendente responsável ou um supervisor transfere", 403);
    if (c.state !== "em_atendimento") return fail("invalid_state", "Só conversas em atendimento podem ser transferidas", 409);
    if (!targetIsAgent || toAgentId === c.agentId) return fail("invalid_target", "Escolha outro atendente ativo");
    this.events.push({ conversationId: c.id, kind: "transferida", actorId: a.userId, toAgentId, at: this.clock() });
    c.agentId = toAgentId;
    this.system(c, "A conversa foi transferida para outro atendente.");
    return { ok: true };
  }

  close(id: string, a: Actor): { ok: true } | Fail {
    const c = this.conversations.get(id);
    if (!c || !this.canView(c, a)) return fail("not_found", "Conversa não encontrada", 404);
    if (!(c.userId === a.userId || a.supervisor || (a.agent && c.agentId === a.userId))) return fail("forbidden", "Sem permissão", 403);
    if (c.state === "encerrado") return { ok: true };
    c.state = "encerrado"; c.closedAt = this.clock();
    this.events.push({ conversationId: c.id, kind: "encerrada", actorId: a.userId, at: c.closedAt });
    this.system(c, "Conversa encerrada.");
    return { ok: true };
  }

  /** Métricas da central: tamanho da fila, em atendimento e tempo médio até a primeira resposta. */
  stats() {
    const all = [...this.conversations.values()];
    const answered = all.filter((c) => c.firstResponseAt !== null);
    return {
      waiting: all.filter((c) => c.state === "aguardando").length,
      active: all.filter((c) => c.state === "em_atendimento").length,
      closed: all.filter((c) => c.state === "encerrado").length,
      avgFirstResponseSec: answered.length ? Math.round(answered.reduce((s, c) => s + (c.firstResponseAt! - c.createdAt), 0) / answered.length / 1000) : null,
      transfers: this.events.filter((e) => e.kind === "transferida").length,
    };
  }
}
