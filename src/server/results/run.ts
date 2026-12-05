/**
 * Uma execução completa do coletor (agendada ou pedida no admin): busca, guarda, registra e avisa
 * quem pediu notificação da modalidade quando um concurso recente fica com o rateio publicado.
 */
import { revalidatePath } from "next/cache";
import { MODALITIES } from "@/domain/modalities";
import { isEnabled } from "@/domain/feature-flags";
import { auditLog, notifications, resultsRepo, settingsStore } from "../context";
import { deliver, pushSender } from "../push/webpush";
import type { CaixaFetcher } from "./caixa";
import { fetchResultados } from "./espelho";
import { syncResults, type SyncOptions } from "./sync";

export async function runResultsSync(actor: string, opts: SyncOptions & { fetcher?: CaixaFetcher } = {}) {
  if (!isEnabled("realResults")) return { skipped: true as const };
  const report = await syncResults(resultsRepo(), opts.fetcher ?? fetchResultados, opts);
  let notified = 0;
  if (report.published.length && (await settingsStore().get()).adjustable.resultNotifications) {
    for (const c of report.published) {
      const items = await notifications().notifyPublishedList(c.modality, MODALITIES[c.modality].name, c.number);
      await deliver(notifications(), pushSender(), items);
      notified += items.length;
    }
  }
  const changed = report.counts.inserted + report.counts.updated > 0;
  if (changed) { try { revalidatePath("/", "layout"); } catch { /* fora de uma requisição do Next */ } }
  await auditLog().record({ actor, action: "results.synced", entity: "results", entityId: "caixa", details: { ...report.counts, notified, errors: report.errors.length } });
  return { skipped: false as const, counts: report.counts, errors: report.errors, published: report.published.map((c) => `${c.modality}#${c.number}`), notified };
}
