/**
 * Dados e ações dos 10 módulos do admin. Cada ação confere a permissão específica e é auditada.
 * Telefones sempre mascarados; nenhum número de jogo sai daqui.
 */
import { MODALITY_LIST, MODALITIES, type ModalityId } from "@/domain/modalities";
import { history as historyOf } from "@/server/results/view";
import { runResultsSync } from "@/server/results/run";
import { AwardLedger, checkGame, type Game } from "@/domain/games";
import { PLAN_LIMITS, PLUS_PRICES } from "@/domain/plans";
import { authService } from "@/server/auth/service";
import { maskPhone } from "@/server/auth/phone";
import { analytics, auditLog, chatService, gameStore, notifications, poolStore, resultsRepo, scanQuota, settingsStore, staffDirectory, subscriptions } from "@/server/context";
import { SUB_STATUS_LABEL } from "@/server/billing/subscriptions";
import { STATE_LABEL } from "@/server/chat/service";
import { can, isStaffRole, MODULE_PERMISSION, ROLE_LABEL, type Permission, type StaffRole } from "./staff";
import { costReport } from "./costs";
import { environmentReadiness } from "./readiness";
import { deliver, pushConfig, pushSender } from "@/server/push/webpush";
import type { PoolInput } from "./pools";
import type { Settings } from "./settings";
import { bootstrapPhones } from "./bootstrap";
import { mfaRepo, mfaStatus } from "@/server/mfa/service";

/** Proprietário = telefone(s) em BOOTSTRAP_ADMIN_PHONES. Ninguém rebaixa, remove ou muda o proprietário. */
async function isOwner(userId: string): Promise<boolean> {
  const p = await authService().getProfile(userId);
  return !!p && bootstrapPhones().has(p.phoneE164);
}

export interface AdminCtx { userId: string; role: StaffRole }
type Out = { status: number; body: unknown };
const ok = (body: unknown): Out => ({ status: 200, body });
const err = (status: number, error: string, message?: string): Out => ({ status, body: { error, message } });
const DAY = 86_400_000;

function period(days: number) { const to = Date.now() + 1; return { from: to - days * DAY, to, days }; }

async function resultsStatus() {
  const [run] = await resultsRepo().lastRuns(1);
  return Promise.all(MODALITY_LIST.map(async (m) => {
    const list = await historyOf(m.id);
    const latest = list[0]!;
    const errors = (run?.errors ?? []).filter((e) => e.modality === m.id).map((e) => `${e.contest ? `#${e.contest}: ` : ""}${e.message}`);
    return {
      modality: m.id, name: m.name, latest: latest.number, status: latest.status, lastSync: latest.fetchedAt,
      pendingPrizes: list.filter((c) => c.status === "awaiting-prizes" || !c.prizes).length,
      lastRun: errors.length ? ("error" as const) : ("ok" as const), errors, source: latest.source,
    };
  }));
}

export async function moduleData(mod: string, ctx: AdminCtx, q: URLSearchParams): Promise<Out> {
  const auth = authService();
  const users = await auth.listProfiles();
  const names = new Map(users.map((u) => [u.id, u.name]));
  switch (mod) {
    case "dashboard": {
      const p = period(30);
      return ok({
        period: p.days, activeUsers: await analytics().activeUsers(p.from, p.to), users: users.length,
        subscribers: users.filter((u) => u.plan === "plus").length,
        funnel: await analytics().funnel(p.from, p.to), support: await chatService().stats(),
        source: await (async () => { const st = await resultsStatus(); const real = st.filter((r) => r.source === "caixa"); return { ok: st.every((r) => r.lastRun === "ok"), lastSync: (real.length ? real : st).map((r) => r.lastSync).sort().at(-1), kind: real.length ? "caixa" : "fixture-demo" }; })(),
      });
    }
    case "usuarios": {
      const term = (q.get("q") ?? "").trim().toLowerCase();
      // consulta sensível auditada (sem o termo buscado: pode conter parte de telefone)
      await auditLog().record({ actor: `user:${ctx.userId}`, action: "admin.users_viewed", entity: "profile", entityId: "*", details: { search: !!term } });
      const digits = term.replace(/\D/g, "");
      const list = users.filter((u) => !term || u.name.toLowerCase().includes(term) || (digits.length >= 4 && u.phoneE164.endsWith(digits))).slice(0, 50);
      return ok({
        users: await Promise.all(list.map(async (u) => ({
          id: u.id, name: u.name, phone: maskPhone(u.phoneE164), plan: u.plan, createdAt: u.createdAt,
          consents: { terms: u.termsVersion, privacy: u.privacyVersion, marketing: u.marketingConsent.granted },
          staffRole: await staffDirectory().roleOf(u.id), sessions: await auth.activeSessions(u.id),
        }))),
        canAct: can(ctx.role, "users.act"),
        // pedidos de recuperação: o número novo completo só para quem pode agir (a equipe liga para confirmar a identidade)
        recoveries: can(ctx.role, "users.act")
          ? await Promise.all((await auth.listRecoveries("pending")).map(async (r) => {
            const acct = users.find((x) => x.id === r.userId);
            return { id: r.id, accountName: acct?.name ?? "—", oldPhone: acct ? maskPhone(acct.phoneE164) : "—", nameGiven: r.nameGiven, newPhone: r.newPhone, createdAt: r.createdAt };
          }))
          : [],
      });
    }
    case "assinaturas": {
      const subs = subscriptions();
      return ok({
        prices: PLUS_PRICES,
        subscriptions: (await subs.list()).map((s) => ({ ref: s.ref, user: names.get(s.userId) ?? "—", product: s.product, status: s.status, statusLabel: SUB_STATUS_LABEL[s.status], periodEnd: s.periodEnd, needsReview: s.needsReview })),
        events: (await subs.repo.listEvents(50)).map((e) => ({ id: e.id, type: e.type, outcome: e.outcome, receivedAt: new Date(e.receivedAt).toISOString() })),
      });
    }
    case "funil": {
      const days = [7, 30, 90].includes(Number(q.get("dias"))) ? Number(q.get("dias")) : 30;
      const p = period(days);
      return ok({ period: days, funnel: await analytics().funnel(p.from, p.to), counts: await analytics().counts(p.from, p.to), activeUsers: (await analytics().activeUsers(p.from, p.to)) });
    }
    case "bolao": return ok({ pools: await poolStore().list(true), modalities: MODALITY_LIST.map((m) => ({ id: m.id, name: m.name })) });
    case "atendimento": {
      const actor = { userId: ctx.userId, agent: true, supervisor: can(ctx.role, "support.supervise") };
      const poolTitles = new Map((await poolStore().list(true)).map((p) => [p.id, p.title]));
      return ok({
        stats: await chatService().stats(),
        queue: (await chatService().queue(actor)).map((c) => ({ id: c.id, userName: c.userName, pool: poolTitles.get(c.poolId) ?? c.poolId, state: c.state, stateLabel: STATE_LABEL[c.state], mine: c.agentId === ctx.userId, assigned: !!c.agentId, createdAt: new Date(c.createdAt).toISOString(), unread: c.unreadForAgent })),
        agents: (await staffDirectory().withPermission("support.queue")).map((m) => ({ id: m.userId, name: names.get(m.userId) ?? "—", role: ROLE_LABEL[m.role] })),
        supervisor: actor.supervisor,
      });
    }
    case "resultados": return ok({ modalities: await resultsStatus(), canReprocess: can(ctx.role, "results.reprocess"), runs: (await auditLog().list({ entity: "results" }, 20)), syncs: await resultsRepo().lastRuns(5) });
    case "custos": return ok({ lines: costReport({ ocr: await scanQuota().completedInPeriod(), otp: await auth.otpSentCount(), push: 0 }), note: "Valores unitários e orçamentos fictícios até os contratos reais." });
    case "configuracoes": {
      const s = settingsStore();
      return ok({
        flags: s.flags(), settings: await s.get(), limits: PLAN_LIMITS, audit: (await auditLog().list({ entity: "settings" }, 20)),
        push: { configured: pushConfig() !== null, devices: await notifications().countSubscriptions() },
        readiness: environmentReadiness(),
      });
    }
    case "permissoes":
      return ok({
        staff: await Promise.all((await staffDirectory().list()).map(async (m) => ({
          ...m, name: names.get(m.userId) ?? "—", roleLabel: ROLE_LABEL[m.role], owner: await isOwner(m.userId), mfa: (await mfaStatus(m.userId)).enrolled,
        }))),
        isOwner: await isOwner(ctx.userId),
        roles: Object.entries(ROLE_LABEL).map(([id, label]) => ({ id, label })),
        audit: await auditLog().list(undefined, 30),
      });
  }
  return err(404, "not_found");
}

const need = (ctx: AdminCtx, p: Permission): Out | null => (can(ctx.role, p) ? null : err(403, "forbidden", "Sem permissão para esta ação"));

export async function moduleAction(mod: string, ctx: AdminCtx, body: Record<string, unknown>): Promise<Out> {
  const audit = (action: string, entity: string, entityId: string, details?: Record<string, unknown>) => auditLog().record({ actor: `user:${ctx.userId}`, action, entity, entityId, details });
  const action = String(body.action ?? "");
  switch (`${mod}:${action}`) {
    case "usuarios:revogar_sessoes": {
      const denied = need(ctx, "users.act"); if (denied) return denied;
      const id = String(body.userId ?? "");
      if (!(await authService().getProfile(id))) return err(404, "not_found");
      await authService().revokeAllSessions(id);
      await audit("user.sessions_revoked", "profile", id);
      return ok({ status: "revoked" });
    }
    case "usuarios:recuperacao_aprovar":
    case "usuarios:recuperacao_recusar": {
      const denied = need(ctx, "users.act"); if (denied) return denied;
      const id = String(body.id ?? "");
      const r = await authService().decideRecovery(id, action === "recuperacao_aprovar", `user:${ctx.userId}`);
      if (!r.ok) return err(r.status, r.code, r.message);
      await audit(`user.recovery_${r.outcome}`, "recovery", id);
      return ok({ status: r.outcome });
    }
    case "assinaturas:reconciliar": {
      const denied = need(ctx, "subs.reconcile"); if (denied) return denied;
      const r = await subscriptions().reconcile();
      await audit("subscriptions.reconciled", "subscription", "*", { checked: r.checked });
      return ok(r);
    }
    case "bolao:criar":
    case "bolao:editar": {
      const denied = need(ctx, "pools.manage"); if (denied) return denied;
      const input = body.pool as PoolInput;
      const r = action === "criar" ? (await poolStore().create(input)) : await poolStore().update(String(body.id ?? ""), input);
      if (!r.ok) return { status: 422, body: { error: "invalid_pool", errors: r.errors } };
      await audit(`pool.${action === "criar" ? "created" : "updated"}`, "pool", r.pool.id);
      return ok({ pool: r.pool });
    }
    case "bolao:publicar":
    case "bolao:despublicar": {
      const denied = need(ctx, "pools.manage"); if (denied) return denied;
      const id = String(body.id ?? "");
      if (!(await poolStore().setPublished(id, action === "publicar"))) return err(404, "not_found");
      await audit(`pool.${action === "publicar" ? "published" : "unpublished"}`, "pool", id);
      return ok({ status: action });
    }
    case "resultados:reprocessar": {
      const denied = need(ctx, "results.reprocess"); if (denied) return denied;
      const modality = String(body.modality ?? "") as ModalityId;
      if (!MODALITIES[modality]) return err(400, "invalid_request");
      const ledger = new AwardLedger();
      const list = await historyOf(modality);
      let checked = 0, added = 0;
      for (const userId of new Set((await authService().listProfiles()).map((p) => p.id))) {
        for (const g of (await gameStore().list(userId)).map((x) => x.game).filter((x): x is Game => !!x && x.modality === modality)) {
          for (const c of checkGame(g, (n) => list.find((k) => k.number === n))) { added += ledger.apply(c).added; checked++; }
        }
      }
      await audit("results.reprocessed", "results", modality, { checked, awards: added });
      return ok({ checked, awards: added });
    }
    case "resultados:notificar": {
      const denied = need(ctx, "results.reprocess"); if (denied) return denied;
      if (!(await settingsStore().get()).adjustable.resultNotifications) return err(409, "disabled", "Notificações desligadas nas configurações");
      const modality = String(body.modality ?? "") as ModalityId;
      if (!MODALITIES[modality]) return err(400, "invalid_request");
      const latest = (await historyOf(modality)).find((c) => c.status === "published" || c.status === "awaiting-prizes");
      if (!latest) return err(409, "nothing_published");
      const list2 = await notifications().notifyPublishedList(modality, MODALITIES[modality].name, latest.number);
      const devices = await deliver(notifications(), pushSender(), list2);
      await audit("results.notified", "results", modality, { contest: latest.number, sent: list2.length, devices });
      return ok({ contest: latest.number, sent: list2.length, devices });
    }
    case "resultados:buscar": {
      const denied = need(ctx, "results.reprocess"); if (denied) return denied;
      const r = await runResultsSync(`user:${ctx.userId}`);
      if (r.skipped) return err(409, "disabled", "Resultados reais desligados");
      return ok({ counts: r.counts, published: r.published, notified: r.notified, errors: r.errors });
    }
    case "configuracoes:salvar": {
      const denied = need(ctx, "settings.manage"); if (denied) return denied;
      const r = await settingsStore().update(body.settings as Partial<Settings>);
      if (!r.ok) return err(422, "invalid_settings", r.error);
      await audit("settings.updated", "settings", "geral", { keys: Object.keys((body.settings as object) ?? {}) });
      return ok({ settings: await settingsStore().get() });
    }
    case "permissoes:conceder": {
      const denied = need(ctx, "staff.manage"); if (denied) return denied;
      const userId = String(body.userId ?? "");
      if (!isStaffRole(body.role) || !(await authService().getProfile(userId))) return err(400, "invalid_request");
      // VULN-04: ninguém altera o próprio papel; o proprietário é intocável; só o proprietário cria administradores
      if (userId === ctx.userId) return err(409, "self_change", "Você não pode alterar o próprio papel");
      if (await isOwner(userId)) return err(403, "owner_protected", "O papel do proprietário não pode ser alterado");
      if (body.role === "admin" && !(await isOwner(ctx.userId))) return err(403, "owner_only", "Só o proprietário concede o papel de Administrador");
      const before = await staffDirectory().roleOf(userId);
      await staffDirectory().grant(userId, body.role, ctx.userId);
      await audit("staff.granted", "staff", userId, { role: body.role, before });
      return ok({ status: "granted" });
    }
    case "permissoes:revogar": {
      const denied = need(ctx, "staff.manage"); if (denied) return denied;
      const userId = String(body.userId ?? "");
      if (userId === ctx.userId) return err(409, "self_revoke", "Você não pode remover o próprio acesso");
      if (await isOwner(userId)) return err(403, "owner_protected", "O acesso do proprietário não pode ser removido");
      const targetRole = await staffDirectory().roleOf(userId);
      if (targetRole === "admin" && !(await isOwner(ctx.userId))) return err(403, "owner_only", "Só o proprietário remove um Administrador");
      if (!(await staffDirectory().revoke(userId))) return err(404, "not_found");
      // desligamento: encerra na hora todas as sessões e o segundo fator da pessoa removida
      await authService().revokeAllSessions(userId);
      await mfaRepo().remove(userId);
      await audit("staff.revoked", "staff", userId, { sessionsRevoked: true });
      return ok({ status: "revoked" });
    }
    case "permissoes:mfa_zerar": {
      const denied = need(ctx, "staff.manage"); if (denied) return denied;
      if (!(await isOwner(ctx.userId))) return err(403, "owner_only", "Só o proprietário zera o autenticador de alguém");
      const userId = String(body.userId ?? "");
      if (!(await mfaRepo().remove(userId))) return err(404, "not_found", "Esta pessoa não tem autenticador cadastrado");
      await authService().revokeAllSessions(userId);
      await audit("staff.mfa_reset", "staff_mfa", userId, { sessionsRevoked: true });
      return ok({ status: "reset" });
    }
  }
  return err(400, "invalid_action");
}

export function allowedModules(role: StaffRole) {
  return Object.entries(MODULE_PERMISSION).filter(([, p]) => can(role, p)).map(([slug]) => slug);
}
