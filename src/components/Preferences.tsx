"use client";

import { useEffect, useState } from "react";
import { KEYS, readKey, writeKey } from "@/lib/storage";

type Theme = "system" | "light" | "dark";
type Scale = "sm" | "md" | "lg" | "xl";

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "Automático" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
];
const SCALES: { value: Scale; label: string }[] = [
  { value: "sm", label: "A-" },
  { value: "md", label: "Padrão" },
  { value: "lg", label: "A+" },
  { value: "xl", label: "A++" },
];
const SCALE_NAMES: Record<Scale, string> = { sm: "pequeno", md: "padrão", lg: "grande", xl: "muito grande" };

export function Preferences() {
  const [theme, setTheme] = useState<Theme>("system");
  const [scale, setScale] = useState<Scale>("md");

  useEffect(() => {
    const t = readKey(KEYS.theme);
    const s = readKey(KEYS.fontScale);
    if (t === "light" || t === "dark") setTheme(t);
    if (s === "sm" || s === "lg" || s === "xl") setScale(s);
  }, []);

  function applyTheme(next: Theme) {
    setTheme(next);
    const root = document.documentElement;
    if (next === "system") delete root.dataset.theme;
    else root.dataset.theme = next;
    writeKey(KEYS.theme, next === "system" ? null : next);
  }

  function applyScale(next: Scale) {
    setScale(next);
    const root = document.documentElement;
    if (next === "md") delete root.dataset.fontScale;
    else root.dataset.fontScale = next;
    writeKey(KEYS.fontScale, next === "md" ? null : next);
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <fieldset className="field">
        <legend>Tema</legend>
        <div className="segmented">
          {THEMES.map((t) => (
            <label key={t.value}>
              <input type="radio" name="theme" value={t.value} checked={theme === t.value} onChange={() => applyTheme(t.value)} />
              {t.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Tamanho da fonte</legend>
        <div className="segmented">
          {SCALES.map((s) => (
            <label key={s.value}>
              <input type="radio" name="font-scale" value={s.value} checked={scale === s.value} onChange={() => applyScale(s.value)} aria-label={`Fonte ${SCALE_NAMES[s.value]}`} />
              <span aria-hidden="true">{s.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
