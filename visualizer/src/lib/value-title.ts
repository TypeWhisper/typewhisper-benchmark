import { formatCount, formatMetric, listJoin } from "./format";
import { languageName, speedMachineLabel, type Column, type Value } from "../data/metrics";
import type { Summary } from "../data/types";

/** Hover text of a table value: the number, its clip count and why it may not compare. */
export function valueTitle(summary: Summary, column: Column, value: Value): string {
  if (value.v == null) {
    if (value.reason) return value.reason;
    if (column.metric === "price") {
      if (value.placeholder === "local") return "Runs on your device: no price per hour";
      return value.detail ?? "No list price recorded for this model";
    }
    if (column.kind === "speed") {
      return column.machine
        ? `No speed run on the ${speedMachineLabel(column)}: local models only, and only those measured there so far`
        : "No speed run: only local models are measured, on the reference Mac mini";
    }
    return value.skipped ? "Skipped: the model does not support this language" : "Not run on these clips";
  }
  const parts = [`${formatMetric(column.metric, value.v)}`];
  if (value.n) parts.push(`${formatCount(value.n)} clips`);
  if (value.detail) parts.push(value.detail);
  if (value.missing.length) {
    const names = value.missing.map((suite) => summary.suites[suite]?.name ?? suite);
    parts.push(`not run on ${listJoin(names)}, so not directly comparable`);
  }
  if (value.outside && column.lang) parts.push(`not trained for ${languageName(column.lang)}`);
  return parts.join(" · ");
}
