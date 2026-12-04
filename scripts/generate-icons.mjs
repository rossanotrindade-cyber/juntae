// Gera os ícones PWA (192, 512, maskable 512, apple 180) a partir do SVG autoral em public/icons/icon.svg.
// Uso: npm run icons  (requer Playwright/Chromium instalados)
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const svg = await readFile(path.join(root, "public/icons/icon.svg"), "utf8");
const maskable = await readFile(path.join(root, "public/icons/icon-maskable.svg"), "utf8");

const targets = [
  { file: "icon-192.png", size: 192, src: svg },
  { file: "icon-512.png", size: 512, src: svg },
  { file: "apple-touch-icon.png", size: 180, src: maskable },
  { file: "icon-maskable-512.png", size: 512, src: maskable },
];

const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${t.src.replace("<svg", `<svg width="${t.size}" height="${t.size}"`)}</body></html>`);
  await page.screenshot({ path: path.join(root, "public/icons", t.file), omitBackground: true, clip: { x: 0, y: 0, width: t.size, height: t.size } });
  console.log("ok", t.file);
}
await browser.close();
