import type { MetricKey, Unit } from "../data/metrics";
import { METRICS } from "../data/metrics";
import { intlLocale, isGerman, tr, trData } from "./i18n";

/** Digits in the visitor's notation: "4.3", German "4,3". */
const local = (digits: string) => (isGerman() ? digits.replace(".", ",") : digits);

export const decimal = (value: number, digits: number): string => local(value.toFixed(digits));
export const localNumber = (value: number): string => local(String(value));
/** "$0.21", German "0,21 $" */
export const dollars = (amount: string): string => (isGerman() ? `${amount}\u00a0$` : `$${amount}`);

export function formatPercent(value: number, digits = 1): string {
  return `${decimal(value * 100, digits)}${isGerman() ? "\u00a0%" : "%"}`;
}

/** "2.9 / 2.4%": the error rate on a device and the benchmark's on the same clips, never split over two lines. */
export function formatRatePair({ wer, reference }: { wer: number; reference: number }): string {
  return `${decimal(wer * 100, 1)}\u00a0/\u00a0${formatPercent(reference)}`;
}

export function formatUnit(unit: Unit, value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "–";
  switch (unit) {
    case "pct":
      return formatPercent(value);
    case "ms":
      return value < 10 ? decimal(value, 1) : formatCount(Math.round(value));
    case "rtf":
      return decimal(value, value < 0.01 ? 4 : value < 1 ? 3 : 2);
    case "x":
      return `${decimal(value, value < 10 ? 1 : 0)}×`;
    case "s":
      return `${decimal(value / 1000, 1)} s`;
    case "mb":
      return `${formatCount(Math.round(value))} MB`;
    case "usd":
      if (value === 0) return tr("free");
      return dollars(decimal(value, value < 1 ? 3 : 2));
  }
}

/** A dollar amount for prose: three significant digits, at least cents ("$0.21", "$0.111", "$0.0288"). */
export function formatUsd(value: number): string {
  const short = String(Number(value.toPrecision(3)));
  return dollars(local((short.split(".")[1]?.length ?? 0) >= 2 ? short : value.toFixed(2)));
}

export function formatMetric(metric: MetricKey, value: number | null | undefined): string {
  return formatUnit(METRICS[metric].unit, value);
}

/** Difference between two values of a metric, e.g. "+1.2 pts" or "×3.4". */
export function formatGap(metric: MetricKey, value: number, reference: number): string {
  const unit = METRICS[metric].unit;
  if (unit === "pct") {
    const points = (value - reference) * 100;
    return `${points >= 0 ? "+" : "−"}${decimal(Math.abs(points), 1)} ${tr("pts")}`;
  }
  if (reference > 0) return `×${decimal(value / reference, value / reference >= 10 ? 0 : 1)}`;
  return "";
}

export function formatCount(value: number): string {
  return value.toLocaleString(intlLocale());
}

export function formatDate(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(isGerman() ? "de-DE" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** The ISO dates in hover texts. They stay as they are in English. */
export const localDate = (iso: string): string => (isGerman() ? formatDate(iso) : iso);

/** `plural(3, "clip")`; both forms are texts of their own in src/i18n. */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatCount(count)} ${trData(count === 1 ? one : many)}`;
}

/** "a, b and c" */
export function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${tr("and")} ${items[items.length - 1]}`;
}
