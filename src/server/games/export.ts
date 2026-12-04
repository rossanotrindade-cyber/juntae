import type { Game } from "@/domain/games";
import { entryToText } from "@/domain/entry-text";
import { MODALITIES } from "@/domain/modalities";

export { entryToText };

export function gamesToTxt(games: Game[]): string {
  const lines = ["Juntaê — meus jogos (exportação)", `Gerado em ${new Date().toISOString()}`, ""];
  for (const g of games) {
    lines.push(`${MODALITIES[g.modality].name} | concurso ${g.firstContest}${g.contestsCount > 1 ? ` a ${g.firstContest + g.contestsCount - 1} (Teimosinha)` : ""} | ${entryToText(g.entry)}`);
  }
  return lines.join("\n") + "\n";
}

/** PDF mínimo (texto, Helvetica), sem dependências. Caracteres fora do Latin-1 são removidos. */
export function textToPdf(text: string): Uint8Array {
  const esc = (s: string) => s.replace(/[\\()]/g, (m) => `\\${m}`).replace(/[^\x20-\xff]/g, "");
  const lines = text.split("\n");
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += 50) pages.push(lines.slice(i, i + 50));
  const objs: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  pages.forEach((pl, i) => {
    const content = `BT /F1 10 Tf 14 TL 50 800 Td ${pl.map((l) => `(${esc(l)}) '`).join(" ")} ET`;
    objs[pageIds[i]!] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i]! + 1} 0 R >>`;
    objs[pageIds[i]! + 1] = `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = Buffer.byteLength(out, "latin1");
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}
