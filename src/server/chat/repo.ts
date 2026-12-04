/** Armazenamento do atendimento: memória (dev) e Postgres (tabelas da Fase D + ajustes da Fase E). */
import type { Sql } from "../db/sql";
import type { Attachment, Conversation, Message, QueueEvent } from "./service";

export type ChatStats = { waiting: number; active: number; closed: number; avgFirstResponseSec: number | null; transfers: number };

export interface ChatRepo {
  /** Exclusão de conta (LGPD): apaga os dados do usuário. No banco, a cascata do perfil já remove; aqui fica explícito. */
  forgetUser(userId: string): Promise<void>;
  /** Exclusão mútua por chave (no banco: transação + trava). Dentro, use apenas o repo recebido. */
  locked<T>(key: string, fn: (r: ChatRepo) => Promise<T>): Promise<T>;
  findOpen(userId: string, poolId: string): Promise<Conversation | null>;
  insertConversation(c: Omit<Conversation, "id">): Promise<Conversation>;
  /** forUpdate: trava a linha até o fim da transação (no banco). */
  getConversation(id: string, forUpdate?: boolean): Promise<Conversation | null>;
  saveConversation(c: Conversation): Promise<void>;
  resetUnread(id: string, who: "user" | "agent"): Promise<void>;
  listForUser(userId: string): Promise<Conversation[]>;
  /** agentId null = supervisor (todas). */
  queue(agentId: string | null): Promise<Conversation[]>;
  insertMessage(m: Omit<Message, "id">): Promise<Message>;
  messagesOf(conversationId: string): Promise<Message[]>;
  insertAttachment(a: Omit<Attachment, "id">): Promise<Attachment>;
  getAttachment(id: string): Promise<Attachment | null>;
  insertEvent(e: QueueEvent): Promise<void>;
  events(): Promise<QueueEvent[]>;
  stats(): Promise<ChatStats>;
}

function computeStats(all: Conversation[], transfers: number): ChatStats {
  const answered = all.filter((c) => c.firstResponseAt !== null);
  return {
    waiting: all.filter((c) => c.state === "aguardando").length,
    active: all.filter((c) => c.state === "em_atendimento").length,
    closed: all.filter((c) => c.state === "encerrado").length,
    avgFirstResponseSec: answered.length ? Math.round(answered.reduce((s, c) => s + (c.firstResponseAt! - c.createdAt), 0) / answered.length / 1000) : null,
    transfers,
  };
}

export class MemoryChatRepo implements ChatRepo {
  async forgetUser(userId: string) {
    const ids = new Set([...this.conversations.values()].filter((c) => c.userId === userId).map((c) => c.id));
    for (const id of ids) this.conversations.delete(id);
    this.messages = this.messages.filter((m) => !ids.has(m.conversationId));
    for (const [k, a] of this.attachments) if (ids.has(a.conversationId)) this.attachments.delete(k);
    this.queueEvents = this.queueEvents.filter((e) => !ids.has(e.conversationId));
  }
  private conversations = new Map<string, Conversation>();
  private messages: Message[] = [];
  private attachments = new Map<string, Attachment>();
  private queueEvents: QueueEvent[] = [];
  private chains = new Map<string, Promise<unknown>>();
  private seq = 0;
  private id(prefix: string) { return `${prefix}${(++this.seq).toString(36)}${Math.random().toString(36).slice(2, 8)}`; }

  async locked<T>(key: string, fn: (r: ChatRepo) => Promise<T>): Promise<T> {
    const prev = this.chains.get(key) ?? Promise.resolve();
    const run = prev.then(() => fn(this), () => fn(this));
    this.chains.set(key, run.catch(() => {}));
    return run;
  }
  async findOpen(userId: string, poolId: string) {
    const c = [...this.conversations.values()].find((x) => x.userId === userId && x.poolId === poolId && x.state !== "encerrado");
    return c ? { ...c } : null;
  }
  async insertConversation(c: Omit<Conversation, "id">) {
    const conv = { ...c, id: this.id("c") };
    this.conversations.set(conv.id, conv);
    return { ...conv };
  }
  async getConversation(id: string) { const c = this.conversations.get(id); return c ? { ...c } : null; }
  async saveConversation(c: Conversation) { this.conversations.set(c.id, { ...c }); }
  async resetUnread(id: string, who: "user" | "agent") {
    const c = this.conversations.get(id);
    if (c) { if (who === "user") c.unreadForUser = 0; else c.unreadForAgent = 0; }
  }
  async listForUser(userId: string) { return [...this.conversations.values()].filter((c) => c.userId === userId).sort((a, b) => b.createdAt - a.createdAt).map((c) => ({ ...c })); }
  async queue(agentId: string | null) {
    return [...this.conversations.values()].filter((c) => agentId === null || c.state === "aguardando" || c.agentId === agentId).sort((x, y) => x.createdAt - y.createdAt).map((c) => ({ ...c }));
  }
  async insertMessage(m: Omit<Message, "id">) { const msg = { ...m, id: this.id("m") }; this.messages.push(msg); return msg; }
  async messagesOf(conversationId: string) { return this.messages.filter((m) => m.conversationId === conversationId); }
  async insertAttachment(a: Omit<Attachment, "id">) { const att = { ...a, id: this.id("a") }; this.attachments.set(att.id, att); return att; }
  async getAttachment(id: string) { return this.attachments.get(id) ?? null; }
  async insertEvent(e: QueueEvent) { this.queueEvents.push(e); }
  async events() { return [...this.queueEvents]; }
  async stats() { return computeStats([...this.conversations.values()], this.queueEvents.filter((e) => e.kind === "transferida").length); }
}

/* ------------------------------------------------------------------ Postgres --- */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ms = (v: unknown) => (v == null ? null : new Date(v instanceof Date ? v : String(v)).getTime());
const iso = (v: number | null) => (v == null ? null : new Date(v).toISOString());
type ConvRow = {
  id: string; profile_id: string; user_name: string; pool_id: string; state: Conversation["state"]; agent_auth_id: string | null;
  created_at: unknown; claimed_at: unknown; first_response_at: unknown; closed_at: unknown; unread_user: number; unread_agent: number;
};
const toConv = (r: ConvRow): Conversation => ({
  id: r.id, userId: r.profile_id, userName: r.user_name, poolId: r.pool_id, state: r.state, agentId: r.agent_auth_id,
  createdAt: ms(r.created_at)!, claimedAt: ms(r.claimed_at), firstResponseAt: ms(r.first_response_at), closedAt: ms(r.closed_at),
  unreadForUser: r.unread_user, unreadForAgent: r.unread_agent,
});
type MsgRow = { id: number | string; conversation_id: string; author: Message["author"]; author_auth_id: string | null; body: string; attachment_id: string | null; created_at: unknown };
const toMsg = (r: MsgRow): Message => ({
  id: String(r.id), conversationId: r.conversation_id, author: r.author, authorId: r.author_auth_id, text: r.body, attachmentId: r.attachment_id, at: ms(r.created_at)!,
});

export class PgChatRepo implements ChatRepo {
  async forgetUser(userId: string) { if (UUID.test(userId)) await this.sql.query("delete from conversations where profile_id = $1", [userId]); }
  constructor(private sql: Sql) {}

  async locked<T>(key: string, fn: (r: ChatRepo) => Promise<T>): Promise<T> {
    return this.sql.tx(async (q) => {
      if (key.startsWith("open:")) await q.query("select pg_advisory_xact_lock(hashtext($1))", [`chat:${key}`]);
      return fn(new PgChatRepo(q));
    });
  }
  async findOpen(userId: string, poolId: string) {
    const [r] = await this.sql.query<ConvRow>("select * from conversations where profile_id = $1 and pool_id = $2 and state <> 'encerrado' limit 1", [userId, poolId]);
    return r ? toConv(r) : null;
  }
  async insertConversation(c: Omit<Conversation, "id">) {
    const [r] = await this.sql.query<ConvRow>(
      `insert into conversations (profile_id, user_name, pool_id, state, agent_auth_id, created_at) values ($1, $2, $3, $4, $5, $6) returning *`,
      [c.userId, c.userName, c.poolId, c.state, c.agentId, iso(c.createdAt)]);
    return toConv(r!);
  }
  async getConversation(id: string, forUpdate = false) {
    if (!UUID.test(id)) return null;
    const [r] = await this.sql.query<ConvRow>(`select * from conversations where id = $1${forUpdate ? " for update" : ""}`, [id]);
    return r ? toConv(r) : null;
  }
  async saveConversation(c: Conversation) {
    await this.sql.query(
      `update conversations set state = $2, agent_auth_id = $3, claimed_at = $4, first_response_at = $5, closed_at = $6, unread_user = $7, unread_agent = $8 where id = $1`,
      [c.id, c.state, c.agentId, iso(c.claimedAt), iso(c.firstResponseAt), iso(c.closedAt), c.unreadForUser, c.unreadForAgent]);
  }
  async resetUnread(id: string, who: "user" | "agent") {
    await this.sql.query(`update conversations set ${who === "user" ? "unread_user" : "unread_agent"} = 0 where id = $1`, [id]);
  }
  async listForUser(userId: string) {
    if (!UUID.test(userId)) return [];
    return (await this.sql.query<ConvRow>("select * from conversations where profile_id = $1 order by created_at desc limit 100", [userId])).map(toConv);
  }
  async queue(agentId: string | null) {
    const rows = agentId === null
      ? await this.sql.query<ConvRow>("select * from conversations order by created_at limit 500")
      : await this.sql.query<ConvRow>("select * from conversations where state = 'aguardando' or agent_auth_id = $1 order by created_at limit 500", [agentId]);
    return rows.map(toConv);
  }
  async insertMessage(m: Omit<Message, "id">) {
    const [r] = await this.sql.query<MsgRow>(
      "insert into messages (conversation_id, author, author_auth_id, body, attachment_id, created_at) values ($1, $2, $3, $4, $5, $6) returning *",
      [m.conversationId, m.author, m.authorId, m.text, m.attachmentId, iso(m.at)]);
    return toMsg(r!);
  }
  async messagesOf(conversationId: string) {
    return (await this.sql.query<MsgRow>("select * from messages where conversation_id = $1 order by id", [conversationId])).map(toMsg);
  }
  async insertAttachment(a: Omit<Attachment, "id">) {
    const [r] = await this.sql.query<{ id: string }>(
      "insert into attachments (conversation_id, mime, size_bytes, uploaded_by, created_at, data) values ($1, $2, $3, $4, $5, $6) returning id",
      [a.conversationId, a.mime, a.size, a.uploadedBy, iso(a.at), Buffer.from(a.bytes)]);
    return { ...a, id: r!.id };
  }
  async getAttachment(id: string) {
    if (!UUID.test(id)) return null;
    const [r] = await this.sql.query<{ id: string; conversation_id: string; mime: string; size_bytes: number; uploaded_by: string; created_at: unknown; data: Uint8Array }>(
      "select * from attachments where id = $1", [id]);
    return r ? { id: r.id, conversationId: r.conversation_id, mime: r.mime, bytes: new Uint8Array(r.data), size: r.size_bytes, uploadedBy: r.uploaded_by, at: ms(r.created_at)! } : null;
  }
  async insertEvent(e: QueueEvent) {
    await this.sql.query("insert into queue_events (conversation_id, kind, actor_auth_id, to_agent_auth_id, created_at) values ($1, $2, $3, $4, $5)",
      [e.conversationId, e.kind, e.actorId, e.toAgentId ?? null, iso(e.at)]);
  }
  async events() {
    const rows = await this.sql.query<{ conversation_id: string; kind: QueueEvent["kind"]; actor_auth_id: string; to_agent_auth_id: string | null; created_at: unknown }>(
      "select * from queue_events order by id desc limit 500");
    return rows.map((r) => ({ conversationId: r.conversation_id, kind: r.kind, actorId: r.actor_auth_id, ...(r.to_agent_auth_id ? { toAgentId: r.to_agent_auth_id } : {}), at: ms(r.created_at)! }));
  }
  async stats() {
    const [r] = await this.sql.query<{ waiting: number; active: number; closed: number; avg: number | string | null; transfers: number }>(`
      select count(*) filter (where state = 'aguardando')::int as waiting,
             count(*) filter (where state = 'em_atendimento')::int as active,
             count(*) filter (where state = 'encerrado')::int as closed,
             round(avg(extract(epoch from first_response_at - created_at)) filter (where first_response_at is not null)) as avg,
             (select count(*)::int from queue_events where kind = 'transferida') as transfers
      from conversations`);
    return { waiting: r!.waiting, active: r!.active, closed: r!.closed, avgFirstResponseSec: r!.avg == null ? null : Number(r!.avg), transfers: r!.transfers };
  }
}
