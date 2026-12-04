import type { MetadataRoute } from "next";
import { brand, colors } from "@/design/tokens";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: `${brand.name} — ${brand.tagline}`,
    short_name: brand.name,
    description: "Resultados, comprovantes e jogos de loterias em um só lugar.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/?origem=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: colors.light.background,
    theme_color: colors.light.primary,
    categories: ["utilities", "entertainment"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
