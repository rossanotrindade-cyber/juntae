/* Juntaê service worker — versionado. Aumente SW_VERSION a cada mudança de estratégia de cache. */
const SW_VERSION = "juntae-sw-v3";
const STATIC_CACHE = `${SW_VERSION}-static`;
const PAGES_CACHE = `${SW_VERSION}-pages`;
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

/**
 * Nunca cachear: APIs internas, autenticação, chat privado, recibos/scanner, assinatura e admin.
 * Também ignoramos qualquer requisição com Authorization ou cookies de sessão explícitos.
 */
const NEVER_CACHE = [/^\/api\//, /^\/auth/, /^\/chat\//, /^\/admin/, /^\/jogos\/scanner/, /^\/assinatura/, /^\/perfil/, /^\/entrar/, /^\/jogos\/conferir/];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(SW_VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isCacheable(request, url) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  if (request.headers.has("authorization")) return false;
  if (NEVER_CACHE.some((re) => re.test(url.pathname))) return false;
  return true;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (!isCacheable(request, url)) return; // segue direto para a rede

  // Assets versionados do Next (hash no nome): cache-first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC_CACHE).then((c) => c.put(request, copy)); }
        return res;
      })),
    );
    return;
  }

  // Navegação de páginas públicas: rede primeiro (dados novos), cache como reserva, depois /offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(PAGES_CACHE).then((c) => c.put(request, copy)); }
          return res;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match(OFFLINE_URL)) || Response.error()),
    );
  }
});

/* Web Push (Fase D: pronto para o adaptador real; entrega atual é simulada no servidor). */
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const title = typeof data.title === "string" ? data.title : "Juntaê";
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/";
  event.waitUntil(self.registration.showNotification(title, { body: typeof data.body === "string" ? data.body : "", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url }, tag: typeof data.tag === "string" ? data.tag : undefined }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const same = list.find((c) => new URL(c.url).pathname === url);
    return same ? same.focus() : self.clients.openWindow(url);
  }));
});
