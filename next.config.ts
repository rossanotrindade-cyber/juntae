import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

/**
 * Content Security Policy. Só em produção (o modo dev do Next precisa de eval).
 * script-src mantém 'unsafe-inline' porque o Next injeta scripts inline de hidratação; trocar por
 * nonce exige renderização dinâmica de todas as páginas (pendência registrada em docs/seguranca.md).
 * O restante fecha o que importa: nada de origens externas, frames, plugins, <base> ou envio de
 * formulários para fora.
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
if (process.env.NODE_ENV === "production") securityHeaders.push({ key: "Content-Security-Policy", value: csp });
securityHeaders.push({ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" });

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // forbidden() para o admin: 403 real quando falta papel de equipe.
  experimental: { authInterrupts: true },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      {
        // O service worker nunca pode ficar preso em cache HTTP: a versão vive no próprio arquivo.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
