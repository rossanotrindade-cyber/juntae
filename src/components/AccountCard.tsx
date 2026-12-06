"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";

type Me = { authenticated: boolean; user?: { name: string; phone: string; plan: string } };

/** Estado de conta no Perfil: visitante (convite para entrar) ou logado (dados e sair). */
export function AccountCard() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState(false);
  const router = useRouter();

  useEffect(() => {
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then((r) => r.json() as Promise<Me>)
      .then(setMe)
      .catch(() => setError(true));
  }, []);

  const [confirming, setConfirming] = useState(false);

  /**
   * Sair. Sempre limpa as páginas guardadas pelo app (cache do service worker). Com "apagar", também
   * remove os jogos guardados neste aparelho: aparelho compartilhado não mostra dados da conta anterior.
   */
  async function logout(wipe: boolean) {
    await postJson("/api/auth/logout", {});
    try { for (const k of await caches.keys()) if (k.includes("-pages")) await caches.delete(k); } catch { /* sem Cache Storage */ }
    if (wipe) {
      try { indexedDB.deleteDatabase("juntae"); } catch { /* sem IndexedDB */ }
      try { for (const k of Object.keys(localStorage)) if (k.startsWith("juntae:") && !/theme|font|contrast|motion/.test(k)) localStorage.removeItem(k); } catch { /* bloqueado */ }
    }
    setConfirming(false);
    setMe({ authenticated: false });
    router.refresh();
  }

  if (error) return <section className="card" aria-live="polite"><p className="muted" style={{ margin: 0 }}>Não foi possível verificar sua conta agora.</p></section>;
  if (!me) return <section className="card" aria-busy="true"><div className="skeleton" style={{ width: "60%" }} /></section>;

  if (!me.authenticated || !me.user) {
    return (
      <section className="card stack" aria-labelledby="conta">
        <h2 id="conta" style={{ margin: 0 }}>Sua conta</h2>
        <p className="muted small" style={{ margin: 0 }}>Você está navegando sem cadastro. Ele só é pedido para salvar jogos, usar o scanner, o chat ou assinar.</p>
        <Link href="/entrar?proximo=/perfil" className="btn btn--primary">Entrar ou criar conta</Link>
      </section>
    );
  }
  return (
    <section className="card stack" aria-labelledby="conta">
      <h2 id="conta" style={{ margin: 0 }}>Olá, {me.user.name}</h2>
      <p className="muted small" style={{ margin: 0 }}>WhatsApp verificado: {me.user.phone}</p>
      <Link href="/perfil/conta" className="btn btn--outline">Conta e dados pessoais</Link>
      {!confirming
        ? <button type="button" className="btn btn--ghost" onClick={() => setConfirming(true)}>Sair</button>
        : (
          <div className="stack" role="group" aria-label="Sair da conta">
            <p className="small" style={{ margin: 0 }}>Este aparelho é usado por outras pessoas? Apague os jogos guardados nele ao sair.</p>
            <button type="button" className="btn btn--outline" onClick={() => void logout(true)}>Sair e apagar dados deste aparelho</button>
            <button type="button" className="btn btn--ghost" onClick={() => void logout(false)}>Só sair</button>
          </div>
        )}
    </section>
  );
}
