/**
 * Direitos do titular (LGPD) sobre a própria conta: exportar e excluir.
 * Correção de nome, consentimento de marketing, aparelhos e troca de número ficam em AuthService.
 * Regras de exclusão (docs/conta.md):
 *  - assinatura vigente bloqueia: o titular cancela antes, para não perder o período pago sem aviso;
 *  - quem é da equipe precisa ter o papel removido antes (evita apagar o último administrador);
 *  - métricas não são apagadas: o id pseudônimo é trocado por um aleatório, preservando só os totais;
 *  - eventos de webhook (sem dados pessoais) e a trilha de auditoria permanecem.
 */
import { authService, type AuthService, type Profile } from "./auth/service";
import { analytics, auditLog, chatService, gameStore, notifications, scanQuota, staffDirectory, subscriptions } from "./context";
import type { GameRepo } from "./games/store";
import type { QuotaRepo } from "./scanner/quota";
import type { NotificationRepo } from "./push/notifications";
import type { ChatService } from "./chat/service";
import type { SubscriptionService } from "./billing/subscriptions";
import type { AnalyticsRepo } from "./analytics/events";
import type { StaffStore } from "./admin/staff-store";
import type { AuditStore } from "./admin/audit";

/** Serviços usados (injetáveis nos testes de contrato; no app vêm do contexto do processo). */
export interface AccountDeps {
  auth: AuthService; games: GameRepo; quota: QuotaRepo; push: NotificationRepo; chat: ChatService;
  subs: SubscriptionService; analytics: AnalyticsRepo; staff: StaffStore; audit: AuditStore;
}
const fromContext = (): AccountDeps => ({
  auth: authService(), games: gameStore(), quota: scanQuota(), push: notifications(), chat: chatService(),
  subs: subscriptions(), analytics: analytics(), staff: staffDirectory(), audit: auditLog(),
});

export const DELETE_CONFIRMATION = "EXCLUIR";

export async function exportData(profile: Profile, d: AccountDeps = fromContext()) {
  const auth = d.auth;
  const conversations = await d.chat.listForUser(profile.id);
  return {
    geradoEm: new Date().toISOString(),
    aviso: "Cópia dos seus dados guardados nos servidores do Juntaê. Jogos salvos só no aparelho (plano Free) são exportados em Jogos > Exportar.",
    perfil: {
      nome: profile.name, whatsapp: profile.phoneE164, verificadoEm: profile.phoneVerifiedAt, maiorDe18DeclaradoEm: profile.adultDeclaredAt,
      termos: profile.termsVersion, privacidade: profile.privacyVersion, plano: profile.plan, criadoEm: profile.createdAt,
      marketing: profile.marketingConsent,
    },
    consentimentos: await auth.consentHistory(profile.id),
    aparelhos: await auth.devices(profile.id),
    jogos: (await d.games.list(profile.id)).map((g) => ({ id: g.id, modalidade: g.modality, criadoEm: g.createdAt, atualizadoEm: g.updatedAt, ...(g.game ? { jogo: g.game } : {}) })),
    leituras: { usadasNoMes: await d.quota.used(profile.id), concluidas: await d.quota.completedFor(profile.id) },
    notificacoes: { preferencias: await d.push.getPrefs(profile.id), enviadas: await d.push.outbox(profile.id) },
    assinaturas: (await d.subs.list()).filter((s) => s.userId === profile.id).map((s) => ({ produto: s.product, status: s.status, fimDoPeriodo: s.periodEnd })),
    atendimento: await Promise.all(conversations.map(async (c) => ({
      id: c.id, estado: c.state, abertoEm: new Date(c.createdAt).toISOString(),
      mensagens: (await d.chat.repo.messagesOf(c.id)).map((m) => ({ autor: m.author === "user" ? "você" : m.author === "agent" ? "atendimento" : "sistema", texto: m.text, anexo: !!m.attachmentId, em: new Date(m.at).toISOString() })),
    }))),
  };
}

export type DeleteResult = { ok: true } | { ok: false; status: number; code: string; message: string };

export async function deleteAccount(profile: Profile, confirmation: string, d: AccountDeps = fromContext()): Promise<DeleteResult> {
  if (confirmation !== DELETE_CONFIRMATION) return { ok: false, status: 400, code: "confirmation_required", message: `Digite ${DELETE_CONFIRMATION} para confirmar` };
  if (await d.staff.roleOf(profile.id)) {
    return { ok: false, status: 409, code: "staff_member", message: "Contas da equipe precisam ter o papel removido por um administrador antes da exclusão" };
  }
  const now = Date.now();
  const active = (await d.subs.list()).some((s) => s.userId === profile.id && (s.status === "active" || s.status === "past_due") && (!s.periodEnd || Date.parse(s.periodEnd) > now));
  if (active) return { ok: false, status: 409, code: "active_subscription", message: "Cancele a assinatura Plus antes de excluir a conta" };

  await d.auth.logoutAll(profile.id);
  await d.games.forgetUser(profile.id);
  await d.quota.forgetUser(profile.id);
  await d.push.forgetUser(profile.id);
  await d.chat.repo.forgetUser(profile.id);
  await d.subs.repo.forgetUser(profile.id);
  await d.analytics.forgetActor(`u:${profile.id}`);
  await d.auth.deleteProfile(profile.id);
  await d.audit.record({ actor: "user:self", action: "user.deleted", entity: "profile", entityId: profile.id });
  return { ok: true };
}
