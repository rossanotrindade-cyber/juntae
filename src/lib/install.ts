/** Detecção de plataforma e de modo standalone para o guia de instalação do PWA. */
export type InstallPlatform = "ios-safari" | "ios-other" | "android" | "in-app" | "desktop";

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true;
}

export function detectPlatform(ua: string): InstallPlatform {
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  // Webviews de apps (Instagram, Facebook, WhatsApp etc.) limitam a instalação.
  if (/FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)/i.test(ua)) return "in-app";
  if (isIOS) return /CriOS|FxiOS|EdgiOS/i.test(ua) ? "ios-other" : "ios-safari";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
