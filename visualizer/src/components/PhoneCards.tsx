import { useId } from "react";
import { bestValue, METRICS, betterFirst, type Column, type Row, type Value } from "../data/metrics";
import type { Summary } from "../data/types";
import { formatMetric, formatRatePair } from "../lib/format";
import type { Dir } from "../lib/url-state";
import { ValueText } from "./LeaderboardTable";
import { PhoneModelCell } from "./model-bits";
import { tr } from "../lib/i18n";

interface Props {
  summary: Summary;
  rows: Row[];
  columns: Column[];
  sortColumn: Column;
  dir: Dir;
  onSort: (column: Column) => void;
  /** The rows ran on a computer, whose error rates are all from our other runs. */
  computer: boolean;
}

function werLabel(values: Value[], computer: boolean): string {
  if (computer) return tr("WER, measured by TypeWhisper with the same model");
  const phone = values.filter((value) => value.onPhone).length;
  if (phone === 0) return tr("WER, from the Mac");
  return phone === values.length ? tr("WER, computed on the phone") : tr("WER, from the Mac or computed on the phone");
}

/** The phone table for narrow screens: one card per model, nothing to scroll sideways. */
export function PhoneCards({ summary, rows, columns, sortColumn, dir, onSort, computer }: Props) {
  const sortId = useId();
  const best = Object.fromEntries(columns.map((column) => [column.id, bestValue(rows, column)]));
  const column = (id: string) => columns.find((candidate) => candidate.id === id) as Column;
  const text = (row: Row, target: Column) => {
    const value = row.values[target.id];
    return <ValueText summary={summary} column={target} value={value} best={value.v != null && value.v === best[target.id]} />;
  };
  const werColumns = columns.filter((candidate) => candidate.metric === "wer");
  return (
    <div>
      <div className="mb-4 flex items-end gap-2">
        <div className="field min-w-0 flex-1">
          <label htmlFor={sortId}>{tr("Sorted by")}</label>
          <select
            id={sortId}
            className="select w-full"
            value={sortColumn.id}
            onChange={(event) => onSort(column(event.target.value))}
          >
            {columns.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {METRICS[candidate.metric].name}
                {candidate.lang ? ` (${candidate.lang.toUpperCase()})` : ""}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="btn" onClick={() => onSort(sortColumn)}>
          {dir === betterFirst(sortColumn) ? tr("Best first") : tr("Worst first")}
        </button>
      </div>
      <ol className="border-t border-hairline">
        {rows.map((row, index) => {
          // Rows without a value come last.
          const rank = row.values[sortColumn.id]?.v != null ? index + 1 : null;
          const measured = werColumns.filter((candidate) => row.values[candidate.id].v != null);
          const open = werColumns.filter((candidate) => row.values[candidate.id].v == null && !row.values[candidate.id].skipped && !row.values[candidate.id].compared);
          const compared = (differs: boolean) => werColumns.filter((candidate) => row.values[candidate.id].compared?.differs === differs);
          const pairs = (list: Column[]) => list.map((candidate) => `${candidate.lang?.toUpperCase()}\u00a0${formatRatePair(row.values[candidate.id].compared!)}`).join(" · ");
          const unsupported = werColumns.filter((candidate) => row.values[candidate.id].skipped);
          const languages = (list: Column[]) => list.map((candidate) => candidate.lang?.toUpperCase()).join(", ");
          return (
            <li key={row.id} className="border-b border-hairline py-4">
              <div className="flex items-start gap-2.5">
                <span className="meta mt-0.5 w-5 flex-none tabular-nums">{rank ?? "–"}</span>
                <PhoneModelCell row={row} />
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 tabular-nums">
                {[
                  { id: "speed", note: null },
                  { id: "wait", note: row.phone?.idle != null ? tr("{time} after idle", { time: formatMetric("idle", row.phone.idle) }) : null },
                  { id: "memory", note: tr("{size} file", { size: formatMetric("memory", row.phone?.sizeMb) }) },
                ].map(({ id, note }) => (
                  <div key={id}>
                    <dt className="meta">{column(id).label}</dt>
                    <dd className="text-[1.0625rem]">{text(row, column(id))}</dd>
                    {note && <dd className="text-xs text-muted">{note}</dd>}
                  </div>
                ))}
              </dl>
              {werColumns.length > 0 && (
                <div className="mt-3 text-sm">
                  {measured.length > 0 && (
                    <>
                      <p className="meta">{werLabel(measured.map((candidate) => row.values[candidate.id]), computer)}</p>
                      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                        {measured.map((candidate) => (
                          <li key={candidate.id}>
                            <span className="text-muted">{candidate.lang?.toUpperCase()}</span> {text(row, candidate)}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {compared(true).length > 0 && <p className="mt-1 text-xs text-muted tabular-nums">{tr("Differs (here / full benchmark): {values}", { values: pairs(compared(true)) })}</p>}
                  {compared(false).length > 0 && <p className="mt-1 text-xs text-muted tabular-nums">{tr("Sample only, other model file (here / full benchmark): {values}", { values: pairs(compared(false)) })}</p>}
                  {open.length > 0 && <p className="mt-1 text-xs text-muted">{tr("Not measured yet: {languages}", { languages: languages(open) })}</p>}
                  {unsupported.length > 0 && <p className="mt-1 text-xs text-muted">{tr("Not supported: {languages}", { languages: languages(unsupported) })}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
