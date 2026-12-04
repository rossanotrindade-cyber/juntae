/** Acesso tolerante a falhas ao localStorage (modo privado, armazenamento bloqueado etc.). */
export const KEYS = {
  theme: "juntae:theme",
  fontScale: "juntae:font-scale",
  onboarding: "juntae:onboarding",
  installDismissed: "juntae:install-dismissed",
  favorites: "juntae:favorites",
} as const;

export function readKey(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeKey(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* sem persistência: preferências valem só nesta visita */
  }
}

/** Script inline executado antes da pintura para evitar "flash" de tema/fonte errados. */
export const PREFS_BOOT_SCRIPT = `(()=>{try{var d=document.documentElement,t=localStorage.getItem("${KEYS.theme}"),f=localStorage.getItem("${KEYS.fontScale}");if(t==="light"||t==="dark")d.dataset.theme=t;if(f==="sm"||f==="lg"||f==="xl")d.dataset.fontScale=f;}catch(e){}})();`;
