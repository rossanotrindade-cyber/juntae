import Link from "next/link";

export default function Forbidden() {
  return (
    <div className="page">
      <div className="card stack">
        <h1 style={{ margin: 0 }}>403 — Acesso restrito</h1>
        <p className="muted" style={{ margin: 0 }}>Esta área exige um perfil de equipe autorizado.</p>
        <Link href="/" className="btn btn--outline">Voltar ao início</Link>
      </div>
    </div>
  );
}
