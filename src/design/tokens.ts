/**
 * Design tokens Juntaê — Direção C: popular, confiável, clara.
 * Espelhados como variáveis CSS em src/app/globals.css (fonte única para estilos).
 * Este arquivo existe para uso em TS (manifest, ícones, testes de contraste).
 */
export const brand = {
  name: "Juntaê",
  tagline: "Tudo em um só lugar.",
} as const;

export const colors = {
  light: {
    primary: "#1346A0", // azul Juntaê
    accent: "#FACC15", // amarelo
    sky: "#60A5FA", // azul claro
    background: "#F5F7FB",
    surface: "#FFFFFF",
    text: "#0F172A", // texto / noite
    textMuted: "#475569",
    border: "#D9E0EC",
    success: "#15803D",
    warning: "#92400E",
    danger: "#B91C1C",
  },
  dark: {
    primary: "#60A5FA",
    accent: "#FACC15",
    sky: "#93C5FD",
    background: "#0F172A",
    surface: "#16213A",
    text: "#F1F5F9",
    textMuted: "#A9B6CA",
    border: "#2A3A5C",
    success: "#4ADE80",
    warning: "#FCD34D",
    danger: "#F87171",
  },
} as const;

export const typography = {
  display: "Outfit", // títulos e logotipo
  ui: "Inter", // interface e números
  scale: { sm: 0.9, md: 1, lg: 1.15, xl: 1.3 }, // multiplicador de fonte ajustável pelo usuário
} as const;

export const layout = {
  minTouchTarget: 44, // px (§2)
  bottomNavHeight: 64,
  sideNavWidth: 248,
  desktopBreakpoint: 1024,
  maxContent: 1120,
} as const;

export const radius = { sm: 8, md: 12, lg: 18, pill: 999 } as const;

/** Contraste WCAG 2.x entre duas cores hex. */
export function contrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.replace("#", ""), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [lum(hexA), lum(hexB)].sort((a, b) => b - a) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
