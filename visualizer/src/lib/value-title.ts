import { formatCount, formatMetric, listJoin } from "./format";
import { languageName, speedMachineLabel, type Column, type Value } from "../data/metrics";
import type { Summary } from "../data/types";
import { tr } from "./i18n";

/** Hover text of a table value: the number, its clip count and why it may not compare. */
export function valueTitle(summary: Summary, column: Column, value: Value): string {
  if (value.v == null) {
    if (value.reason) return value.reason;
    if (column.metric === "price") {
      if (value.placeholder === "local") return tr("Runs on your device: no price per hour");
      return value.detail ?? tr("No list price recorded for this model");
    }
    if (column.kind === "speed") {
      return column.machine
        ? tr("No speed run on the {speedMachineLabel}: local models only, and only those measured there so far", { speedMachineLabel: speedMachineLabel(column) })
        : tr("No speed run: only local models are measured, on the reference Mac mini");
    }
    return value.skipped ? tr("Skipped: the model does not support this language") : tr("Not run on these clips");
  }
  const parts = [`${formatMetric(column.metric, value.v)}`];
  if (value.n) parts.push(tr("{n} clips", { n: formatCount(value.n) }));
  if (value.detail) parts.push(value.detail);
  if (value.missing.length) {
    const names = value.missing.map((suite) => summary.suites[suite]?.name ?? suite);
    parts.push(tr("not run on {names}, so not directly comparable", { names: listJoin(names) }));
  }
  if (value.outside && column.lang) parts.push(tr("not trained for {lang}", { lang: languageName(column.lang) }));
  return parts.join(" · ");
}
