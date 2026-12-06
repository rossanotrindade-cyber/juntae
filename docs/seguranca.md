# Cabeçalhos de segurança

> Auditoria completa de segurança (06/12/2026, Master Security Protocol V1.0): ver [`docs/seguranca/`](seguranca/01_AUDITORIA_SEGURANCA.md).

Definidos em `next.config.ts`, para todas as rotas:

| Cabeçalho | Valor | Por quê |
|---|---|---|
| Content-Security-Policy (só produção) | `default-src 'self'`; scripts, estilos, imagens, fontes e conexões só do próprio site; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'` | Reduz o estrago de qualquer injeção: nada carrega ou envia dados para outros domínios |
| Strict-Transport-Security | `max-age=31536000; includeSubDomains` | Sempre HTTPS |
| X-Frame-Options | `DENY` | Sem clickjacking (redundante com frame-ancestors) |
| X-Content-Type-Options | `nosniff` | |
| Referrer-Policy | `strict-origin-when-cross-origin` | |
| Permissions-Policy | câmera só do próprio site (scanner); microfone e localização desligados | |

Pendência conhecida: `script-src` ainda permite `'unsafe-inline'`, porque o Next injeta scripts inline de hidratação. A troca por nonce exige renderizar todas as páginas dinamicamente (perde o cache estático); avaliar na revisão de segurança antes da publicação comercial. Verificado: nenhuma violação de CSP no console nas páginas principais e e2e completo verde com a política ligada.
