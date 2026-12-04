"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { KEYS, readKey, writeKey } from "@/lib/storage";
import { isStandalone } from "@/lib/install";

/** Convite pulável para instalar. Não insiste: some ao dispensar ou quando já está em modo app. */
export function InstallInvite() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    setShow(!isStandalone() && readKey(KEYS.installDismissed) === null && readKey(KEYS.onboarding) !== null);
  }, []);
  if (!show) return null;
  return (
    <aside className="card" aria-labelledby="install-invite" style={{ borderColor: "var(--c-sky)" }}>
      <h2 id="install-invite" style={{ fontSize: "1.05rem" }}>Tenha o Juntaê na tela inicial</h2>
      <p className="muted small">Abra os resultados com um toque, como um app. Leva poucos segundos.</p>
      <div className="row">
        <Link href="/instalar" className="btn btn--primary">Ver como instalar</Link>
        <button type="button" className="btn btn--ghost" onClick={() => { writeKey(KEYS.installDismissed, "1"); setShow(false); }}>
          Agora não
        </button>
      </div>
    </aside>
  );
}
