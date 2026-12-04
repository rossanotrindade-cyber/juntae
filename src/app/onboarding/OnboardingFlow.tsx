"use client";

import { track } from "@/components/Analytics";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KEYS, writeKey } from "@/lib/storage";

const STEPS = [
  { art: "📋", title: "Resultados em um só lugar", text: "Veja os últimos concursos, o histórico e o calendário de todas as modalidades, sem precisar criar conta." },
  { art: "📷", title: "Fotografe e confira", text: "Leia o comprovante pela câmera ou por uma imagem salva. Você revisa os números antes de salvar." },
  { art: "🗂️", title: "Organize seus jogos", text: "Guarde seus jogos e acompanhe a conferência automática quando o resultado oficial for publicado." },
];

export function OnboardingFlow() {
  const [step, setStep] = useState(0);
  const router = useRouter();
  const current = STEPS[step]!;
  const last = step === STEPS.length - 1;

  function finish(status: "concluido" | "pulado") {
    track(status === "concluido" ? "onboarding_concluido" : "onboarding_pulado");
    writeKey(KEYS.onboarding, status);
    router.replace("/");
  }

  return (
    <div className="onboarding">
      <section className="onboarding__card" aria-roledescription="apresentação" aria-label={`Passo ${step + 1} de ${STEPS.length}`}>
        <div className="onboarding__art" aria-hidden="true">{current.art}</div>
        <h1 aria-live="polite">{current.title}</h1>
        <p className="muted">{current.text}</p>
        <div className="dots" aria-hidden="true">
          {STEPS.map((_, i) => <span key={i} aria-current={i === step ? "step" : undefined} />)}
        </div>
        <p className="sr-only">Passo {step + 1} de {STEPS.length}</p>
        <button type="button" className="btn btn--primary btn--block" onClick={() => (last ? finish("concluido") : setStep(step + 1))}>
          {last ? "Começar a explorar" : "Próximo"}
        </button>
        {!last && (
          <button type="button" className="btn btn--ghost btn--block" onClick={() => finish("pulado")}>
            Pular apresentação
          </button>
        )}
        <p className="small muted" style={{ margin: 0 }}>Uso exclusivo para maiores de 18 anos.</p>
      </section>
    </div>
  );
}
