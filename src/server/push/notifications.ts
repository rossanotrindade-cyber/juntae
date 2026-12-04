/**
 * Notificações de resultado (opt-in). Entrega por adaptador: MOCK grava numa caixa de saída visível no
 * Perfil; o adaptador Web Push real (VAPID) entra após validação em aparelhos. Sem duplicatas:
 * uma notificação por usuário + modalidade + concurso (chave primária no banco).
 */
import type { ModalityId } from "@/domain/modalities";
import type { Sql } from "../db/sql";

export interface PushPrefs { enabled: boolean; modalities: ModalityId[]; updatedAt: string }
export interface Outbox { key: string; userId: string; title: string; body: string; url: string; at: string }

export interface PushAdapter { readonly kind: "mock" | "webpush"; send(userId: string, n: { title: string; body: string; url: string }): Promise<void> | void }

export interface NotificationRepo {
  /** Exclusão de conta (LGPD): apaga os dados do usuário. No banco, a cascata do perfil já remove; aqui fica explícito. */
  forgetUser(userId: string): Promise<void>;
  getPrefs(userId: string): Promise<PushPrefs>;
  setPrefs(userId: string, p: { enabled: boolean; modalities: ModalityId[] }): Promise<PushPrefs>;
  notifyPublished(modality: ModalityId, modalityName: string, contest: number): Promise<number>;
  outbox(userId: string): Promise<Outbox[]>;
  subscribers(): Promise<number>;
}

const message = (modalityName: string, modality: ModalityId, contest: number) => ({
  title: `Resultado da ${modalityName}`, body: `Concurso ${contest} publicado. Confira seus jogos.`, url: `/loterias/${modality}`,
});
const EMPTY: PushPrefs = { enabled: false, modalities: [], updatedAt: "" };

export class NotificationService implements NotificationRepo {
  async forgetUser(userId: string) { this.prefs.delete(userId); for (const [k, o] of this.sent) if (o.userId === userId) this.sent.delete(k); }
  private prefs = new Map<string, PushPrefs>();
  private sent = new Map<string, Outbox>();
  constructor(private clock: () => number = () => Date.now()) {}

  async getPrefs(userId: string) { return this.prefs.get(userId) ?? { ...EMPTY }; }
  async setPrefs(userId: string, p: { enabled: boolean; modalities: ModalityId[] }) {
    const v = { enabled: !!p.enabled, modalities: [...new Set(p.modalities)], updatedAt: new Date(this.clock()).toISOString() };
    this.prefs.set(userId, v);
    return v;
  }
  /** Dispara após publicação validada. Retorna quantas notificações NOVAS saíram. */
  async notifyPublished(modality: ModalityId, modalityName: string, contest: number) {
    let n = 0;
    for (const [userId, p] of this.prefs) {
      if (!p.enabled || !p.modalities.includes(modality)) continue;
      const key = `${userId}:${modality}:${contest}`;
      if (this.sent.has(key)) continue;
      this.sent.set(key, { key, userId, ...message(modalityName, modality, contest), at: new Date(this.clock()).toISOString() });
      n++;
    }
    return n;
  }
  async outbox(userId: string) { return [...this.sent.values()].filter((o) => o.userId === userId).reverse(); }
  async subscribers() { return [...this.prefs.values()].filter((p) => p.enabled).length; }
}

const isoOf = (v: unknown) => new Date(v instanceof Date ? v : String(v)).toISOString();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PgNotificationService implements NotificationRepo {
  async forgetUser(userId: string) {
    if (!UUID.test(userId)) return;
    await this.sql.query("delete from notifications_sent where profile_id = $1", [userId]);
    await this.sql.query("delete from push_prefs where profile_id = $1", [userId]);
  }
  constructor(private sql: Sql, private clock: () => number = () => Date.now()) {}
  async getPrefs(userId: string): Promise<PushPrefs> {
    if (!UUID.test(userId)) return { ...EMPTY };
    const [r] = await this.sql.query<{ enabled: boolean; modalities: ModalityId[]; updated_at: unknown }>("select enabled, modalities, updated_at from push_prefs where profile_id = $1", [userId]);
    return r ? { enabled: r.enabled, modalities: r.modalities, updatedAt: isoOf(r.updated_at) } : { ...EMPTY };
  }
  async setPrefs(userId: string, p: { enabled: boolean; modalities: ModalityId[] }) {
    const mods = [...new Set(p.modalities)];
    const at = new Date(this.clock()).toISOString();
    await this.sql.query(
      `insert into push_prefs (profile_id, enabled, modalities, updated_at) values ($1, $2, $3::text[], $4)
       on conflict (profile_id) do update set enabled = excluded.enabled, modalities = excluded.modalities, updated_at = excluded.updated_at`,
      [userId, !!p.enabled, mods, at]);
    return { enabled: !!p.enabled, modalities: mods, updatedAt: at };
  }
  async notifyPublished(modality: ModalityId, modalityName: string, contest: number) {
    const m = message(modalityName, modality, contest);
    const rows = await this.sql.query(
      `insert into notifications_sent (profile_id, modality_id, contest_number, sent_at, title, body, url)
       select profile_id, $1, $2, $3, $4, $5, $6 from push_prefs where enabled and $1 = any(modalities)
       on conflict do nothing returning profile_id`,
      [modality, contest, new Date(this.clock()).toISOString(), m.title, m.body, m.url]);
    return rows.length;
  }
  async outbox(userId: string) {
    if (!UUID.test(userId)) return [];
    const rows = await this.sql.query<{ profile_id: string; modality_id: string; contest_number: number; sent_at: unknown; title: string; body: string; url: string }>(
      "select * from notifications_sent where profile_id = $1 order by sent_at desc limit 50", [userId]);
    return rows.map((r) => ({ key: `${r.profile_id}:${r.modality_id}:${r.contest_number}`, userId: r.profile_id, title: r.title ?? "", body: r.body ?? "", url: r.url ?? "/", at: isoOf(r.sent_at) }));
  }
  async subscribers() {
    const [r] = await this.sql.query<{ n: number | string }>("select count(*)::int as n from push_prefs where enabled");
    return Number(r?.n ?? 0);
  }
}
