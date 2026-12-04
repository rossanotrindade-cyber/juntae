"use client";

import { useEffect, useState } from "react";
import { detectPlatform, isStandalone, type BeforeInstallPromptEvent, type InstallPlatform } from "@/lib/install";

/**
 * Guia de instalação (§4). Usa o prompt nativo quando o navegador oferece; caso contrário, instruções.
 * Nunca simula instalação concluída: o resultado do prompt é apenas repassado ao usuário.
 */
export function InstallGuide() {
  const [platform, setPlatform] = useState<InstallPlatform>("desktop");
  const [standalone, setStandalone] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setPlatform(detectPlatform(navigator.userAgent));
    setStandalone(isStandalone());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  async function promptInstall() {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    setDeferred(null);
    setMessage(
      choice.outcome === "accepted"
        ? "O navegador recebeu o pedido de instalação. Confira o ícone na tela inicial."
        : "Instalação cancelada. Você pode instalar depois por aqui.",
    );
  }

  if (standalone) {
    return <p className="badge badge--ok" role="status">O Juntaê já está aberto como app neste aparelho.</p>;
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      {deferred && (
        <button type="button" className="btn btn--primary" onClick={promptInstall}>
          Instalar o Juntaê
        </button>
      )}
      {message && <p role="status">{message}</p>}

      <section className="card" aria-labelledby="android">
        <h2 id="android">Android (Chrome)</h2>
        <ol>
          <li>Se aparecer o botão <strong>Instalar o Juntaê</strong> acima, toque nele.</li>
          <li>Se não aparecer, toque no menu <strong>⋮</strong> do Chrome.</li>
          <li>Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</li>
        </ol>
      </section>

      <section className="card" aria-labelledby="ios">
        <h2 id="ios">iPhone e iPad (Safari)</h2>
        <ol>
          <li>Abra esta página no <strong>Safari</strong>.</li>
          <li>Toque em <strong>Compartilhar</strong> (quadrado com seta para cima).</li>
          <li>Escolha <strong>Adicionar à Tela de Início</strong> e depois <strong>Adicionar</strong>.</li>
        </ol>
        {platform === "ios-other" && <p className="demo-banner">No iPhone, a instalação funciona pelo Safari. Abra este endereço no Safari.</p>}
      </section>

      {platform === "in-app" && (
        <p className="demo-banner" role="note">
          Você abriu o link dentro de outro app, que pode limitar a instalação. Use “Abrir no navegador” e siga os passos acima.
        </p>
      )}
    </div>
  );
}
