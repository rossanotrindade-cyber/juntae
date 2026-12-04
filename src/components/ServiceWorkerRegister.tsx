"use client";

import { useEffect } from "react";

/** Registra o service worker apenas em produção (em dev, o cache atrapalha o hot reload). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* falha de registro não impede o uso do site */
    });
  }, []);
  return null;
}
