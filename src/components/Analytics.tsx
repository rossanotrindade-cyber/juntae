"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isStandalone } from "@/lib/install";

const KEY = "juntae:anon-id";

function anonId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) { id = crypto.randomUUID().replace(/-/g, "").slice(0, 24); localStorage.setItem(KEY, id); }
    return id;
  } catch { return "sem-armazenamento"; }
}

/** Evento minimizado (sem dados pessoais). Falhas são ignoradas: métricas nunca quebram a navegação. */
export function track(name: string, props?: Record<string, string>) {
  try {
    void fetch("/api/eventos", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", keepalive: true, body: JSON.stringify({ name, anonId: anonId(), props }) }).catch(() => {});
  } catch { /* ignore */ }
}

/** Visita (uma por navegador) e instalação detectada (modo app). */
export function AnalyticsBoot() {
  const path = usePathname();
  useEffect(() => {
    if (path?.startsWith("/admin")) return;
    track("visita");
    if (isStandalone()) track("instalacao_detectada");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

export function PlusViewTracker({ feature }: { feature: string }) {
  useEffect(() => { track("plus_visualizado", { feature }); }, [feature]);
  return null;
}
