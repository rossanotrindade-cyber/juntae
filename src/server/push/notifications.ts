/**
 * Notificações de resultado (opt-in). Entrega por adaptador: MOCK grava numa caixa de saída visível no
 * Perfil; o adaptador Web Push real (VAPID) entra na Fase E após validação em aparelhos. Sem duplicatas:
 * uma notificação por usuário + modalidade + concurso.
 */
import type { ModalityId } from "@/domain/modalities";

export interface PushPrefs { enabled: boolean; modalities: ModalityId[]; updatedAt: string }
export interface Outbox { key: string; userId: string; title: string; body: string; url: string; at: string }

export interface PushAdapter { readonly kind: "mock" | "webpush"; send(userId: string, n: { title: string; body: string; url: string }): Promise<void> | void }

export class NotificationService {
  private prefs = new Map<string, PushPrefs>();
  private sent = new Map<string, Outbox>();
  constructor(private clock: () => number = () => Date.now()) {}

  getPrefs(userId: string): PushPrefs { return this.prefs.get(userId) ?? { enabled: false, modalities: [], updatedAt: "" }; }
  setPrefs(userId: string, p: { enabled: boolean; modalities: ModalityId[] }) {
    const v = { enabled: !!p.enabled, modalities: [...new Set(p.modalities)], updatedAt: new Date(this.clock()).toISOString() };
    this.prefs.set(userId, v);
    return v;
  }

  /** Dispara após publicação validada. Retorna quantas notificações NOVAS saíram. */
  notifyPublished(modality: ModalityId, modalityName: string, contest: number): number {
    let n = 0;
    for (const [userId, p] of this.prefs) {
      if (!p.enabled || !p.modalities.includes(modality)) continue;
      const key = `${userId}:${modality}:${contest}`;
      if (this.sent.has(key)) continue;
      this.sent.set(key, { key, userId, title: `Resultado da ${modalityName}`, body: `Concurso ${contest} publicado. Confira seus jogos.`, url: `/loterias/${modality}`, at: new Date(this.clock()).toISOString() });
      n++;
    }
    return n;
  }

  outbox(userId: string) { return [...this.sent.values()].filter((o) => o.userId === userId).reverse(); }
  subscribers() { return [...this.prefs.values()].filter((p) => p.enabled).length; }
}
