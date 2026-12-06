/**
 * Prontidão do ambiente publicado (Admin > Configurações). Diz o que está configurado e o que falta,
 * SEM expor valores: nenhuma variável secreta sai do servidor, nem mascarada.
 */
import { pushConfig } from "@/server/push/webpush";
import { bootstrapPhones } from "./bootstrap";
import { appEnv, otpProviderKind, twilioConfig } from "@/server/auth/otp-adapter";

export type ReadinessStatus = "ok" | "atencao" | "pendente";
export interface ReadinessItem { key: string; label: string; status: ReadinessStatus; detail: string; who: "Rossano" | "Claude" | "—"; envVar?: string; generatorNote?: string }

type Env = Record<string, string | undefined>;

export function environmentReadiness(env: Env = process.env): ReadinessItem[] {
  const items: ReadinessItem[] = [];
  const has = (k: string) => !!env[k]?.trim();

  items.push(has("POSTGRES_URL")
    ? { key: "db", label: "Banco de dados", status: "ok", detail: "Dados guardados no Postgres (Supabase).", who: "—" }
    : { key: "db", label: "Banco de dados", status: "pendente", detail: "Sem POSTGRES_URL: os dados ficam só na memória e somem a cada publicação.", who: "Rossano" });

  const auth = env.AUTH_SECRET?.trim() ?? "";
  if (auth.length >= 32) items.push({ key: "auth", label: "Segredo de login (AUTH_SECRET)", status: "ok", detail: "Segredo próprio configurado.", who: "—" });
  else if ((env.SUPABASE_JWT_SECRET?.trim().length ?? 0) >= 32) items.push({ key: "auth", label: "Segredo de login (AUTH_SECRET)", status: "atencao", detail: "Funciona com um segredo derivado do Supabase. Antes do lançamento, gere um próprio abaixo. Ao trocar, todos precisam entrar de novo.", who: "Rossano", envVar: "AUTH_SECRET", generatorNote: "Depois disso, todos precisam entrar de novo com o código." });
  else items.push({ key: "auth", label: "Segredo de login (AUTH_SECRET)", status: "pendente", detail: auth ? "AUTH_SECRET curto demais (mínimo 32 caracteres)." : "Sem AUTH_SECRET: cada servidor usa um segredo diferente e as sessões não se mantêm.", who: "Rossano", envVar: "AUTH_SECRET", generatorNote: "Depois disso, todos precisam entrar de novo com o código." });

  items.push(bootstrapPhones().size > 0
    ? { key: "bootstrap", label: "Primeiro administrador", status: "ok", detail: "Telefone do proprietário configurado (BOOTSTRAP_ADMIN_PHONES).", who: "—" }
    : { key: "bootstrap", label: "Primeiro administrador", status: "atencao", detail: "BOOTSTRAP_ADMIN_PHONES vazio. Se já existe um administrador, pode ficar assim.", who: "Rossano" });

  items.push(pushConfig(env)
    ? { key: "push", label: "Avisos no aparelho (Web Push)", status: "ok", detail: "Chaves VAPID válidas.", who: "—" }
    : { key: "push", label: "Avisos no aparelho (Web Push)", status: "pendente", detail: "Faltam as chaves VAPID (ou estão inválidas). A entrega fica simulada.", who: "Rossano" });

  const otp = otpProviderKind(env);
  items.push(otp === "twilio-verify"
    ? { key: "otp", label: "Código por WhatsApp (Twilio Verify)", status: "ok", detail: "Ligado: a Twilio envia e confere o código.", who: "—" }
    : twilioConfig(env)
      ? { key: "otp", label: "Código por WhatsApp (Twilio Verify)", status: "atencao", detail: "Chaves da Twilio configuradas. Falta ligar (OTP_PROVIDER=twilio-verify) depois do teste com um número real.", who: "Claude" }
      : { key: "otp", label: "Código por WhatsApp (Twilio Verify)", status: "pendente", detail: "Faltam TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN e TWILIO_VERIFY_SERVICE_SID (ou algum está em formato inválido). Até lá, o código é simulado.", who: "Rossano" });

  const realOtp = otp === "twilio-verify";
  items.push(appEnv(env) !== "production"
    ? { key: "appenv", label: "Modo do site", status: "atencao", detail: "Modo de testes: o código de verificação aparece na tela. Nunca usar com clientes reais.", who: "Claude" }
    : realOtp
      ? { key: "appenv", label: "Modo do site", status: "ok", detail: "Produção: código enviado pelo WhatsApp, nunca na tela.", who: "—" }
      : { key: "appenv", label: "Modo do site", status: "atencao", detail: "Produção protegida: o código nunca aparece na tela. Até o WhatsApp real (Twilio) ser ligado, novos logins ficam fechados; quem já entrou continua conectado.", who: "Claude" });

  items.push((env.BILLING_WEBHOOK_SECRET?.trim().length ?? 0) >= 32
    ? { key: "billing", label: "Assinatura (webhook)", status: "ok", detail: "Segredo do webhook configurado.", who: "—" }
    : { key: "billing", label: "Assinatura (webhook)", status: "atencao", detail: "Só será necessário quando a Perfect Pay autorizar o checkout real. Até lá, o webhook fica desligado e recusa qualquer evento.", who: "Rossano" });

  items.push((env.CRON_SECRET?.trim().length ?? 0) >= 32
    ? { key: "cron", label: "Busca automática de resultados (CRON_SECRET)", status: "ok", detail: "Só a Vercel consegue disparar a busca agendada.", who: "—" }
    : { key: "cron", label: "Busca automática de resultados (CRON_SECRET)", status: "atencao", detail: "A busca funciona, limitada a uma vez a cada 10 minutos. Com um segredo próprio, só a Vercel consegue dispará-la.", who: "Rossano", envVar: "CRON_SECRET" });

  return items;
}
