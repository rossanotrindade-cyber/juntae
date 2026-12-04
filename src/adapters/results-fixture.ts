import type { ResultsSource } from "./types";
import { contestHistory, latestContest } from "@/fixtures/contests";

/** Fonte de resultados de demonstração. Única fonte ativa na Fase A. */
export const fixtureResultsSource: ResultsSource = {
  kind: "fixture-demo",
  async latest(modality) {
    return latestContest(modality);
  },
  async history(modality, opts) {
    const all = contestHistory(modality);
    return opts?.limit ? all.slice(0, opts.limit) : all;
  },
};
