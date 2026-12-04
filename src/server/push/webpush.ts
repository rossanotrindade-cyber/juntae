/**
 * Entrega Web Push (padrão aberto: RFC 8030 + VAPID RFC 8292 + criptografia RFC 8291), via a
 * biblioteca web-push. Não há conta de terceiros: as chaves VAPID são do próprio Juntaê e ficam só
 * nas variáveis de ambiente (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT).
 * Sem chaves configuradas, a entrega continua simulada (caixa de saída no Perfil).
 */
import webpush from "web-push";
import type { DeviceSubscription, NotificationRepo, Outbox } from "./notifications";

export interface PushConfig { publicKey: string; privateKey: string; subject: string }

const B64URL = /^[A-Za-z0-9_-]+$/;

/** Chaves VAPID do ambiente; null quando ausentes ou malformadas (entrega simulada). */
export function pushConfig(env: Record<string, string | undefined> = process.env): PushConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim() || "mailto:contato@juntae.app";
  if (!publicKey || !privateKey || !B64URL.test(publicKey) || !B64URL.test(privateKey)) return null;
  if (publicKey.length !== 87 || privateKey.length !== 43) return null; // P-256: ponto não comprimido (65 bytes) e escalar (32 bytes)
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

/**
 * Serviços de push conhecidos. O servidor faz requisições ao endpoint informado pelo navegador,
 * então só aceitamos estes hosts (evita usar o servidor para chamar endereços arbitrários).
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/];

export function validateSubscription(v: unknown): DeviceSubscription | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof o.endpoint !== "string" || o.endpoint.length > 1024) return null;
  let url: URL;
  try { url = new URL(o.endpoint); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || !PUSH_HOSTS.some((re) => re.test(url.hostname))) return null;
  const p256dh = o.keys?.p256dh, auth = o.keys?.auth;
  if (typeof p256dh !== "string" || typeof auth !== "string" || !B64URL.test(p256dh.replace(/=+$/, "")) || !B64URL.test(auth.replace(/=+$/, ""))) return null;
  if (p256dh.length < 80 || p256dh.length > 100 || auth.length < 16 || auth.length > 30) return null;
  return { endpoint: url.toString(), keys: { p256dh, auth } };
}

export type SendOutcome = "sent" | "expired" | "failed";
export interface PushSender { readonly kind: "webpush" | "mock"; send(sub: DeviceSubscription, payload: string): Promise<SendOutcome> }

export class WebPushSender implements PushSender {
  readonly kind = "webpush" as const;
  constructor(private cfg: PushConfig) {}
  async send(sub: DeviceSubscription, payload: string): Promise<SendOutcome> {
    try {
      await webpush.sendNotification(sub, payload, {
        vapidDetails: { subject: this.cfg.subject, publicKey: this.cfg.publicKey, privateKey: this.cfg.privateKey },
        TTL: 6 * 3600, urgency: "normal", timeout: 10_000,
      });
      return "sent";
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      return code === 404 || code === 410 ? "expired" : "failed"; // nunca registrar o endpoint em log
    }
  }
}

/** Testes: guarda o que seria enviado. */
export class MockPushSender implements PushSender {
  readonly kind = "mock" as const;
  readonly sent: { endpoint: string; payload: string }[] = [];
  expired = new Set<string>();
  async send(sub: DeviceSubscription, payload: string): Promise<SendOutcome> {
    if (this.expired.has(sub.endpoint)) return "expired";
    this.sent.push({ endpoint: sub.endpoint, payload });
    return "sent";
  }
}

export function pushSender(): PushSender | null {
  const cfg = pushConfig();
  return cfg ? new WebPushSender(cfg) : null;
}

export type DeliveryReport = { sent: number; expired: number; failed: number };

/** Entrega notificações nos aparelhos inscritos; inscrições expiradas são removidas. */
export async function deliver(repo: NotificationRepo, sender: PushSender | null, items: Pick<Outbox, "userId" | "title" | "body" | "url" | "key">[]): Promise<DeliveryReport> {
  const report: DeliveryReport = { sent: 0, expired: 0, failed: 0 };
  if (!sender) return report;
  for (const n of items) {
    const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.key });
    for (const sub of await repo.subscriptionsOf(n.userId)) {
      const r = await sender.send(sub, payload);
      report[r]++;
      if (r === "expired") await repo.removeSubscription(null, sub.endpoint);
    }
  }
  return report;
}
