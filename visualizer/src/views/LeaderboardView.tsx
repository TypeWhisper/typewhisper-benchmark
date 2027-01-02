import { Cpu, Smartphone } from "lucide-react";
import { useId, useMemo } from "react";
import { Link } from "../lib/app-state";
import { useAppState } from "../lib/app-state-context";
import { MAX_COMPARE, withView, type Dir } from "../lib/url-state";
import { formatCount, formatDate, formatPercent, formatUnit, listJoin, localNumber, plural } from "../lib/format";
import {
  allModelIds,
  betterFirst,
  chartMax,
  chartScale,
  latestRun,
  buildColumns,
  buildRows,
  languageName,
  matchesModelFilters,
  METRICS,
  priceColumn,
  resolveColumn,
  sortRows,
  type Column,
} from "../data/metrics";
import { cpuOnly, emptyNote, isCommunity, isComputer, phoneColumns, phoneLabel, phoneRows, selectedPhone, withoutPhone, withValues } from "../data/phone";
import type { PhoneInfo, Summary } from "../data/types";
import { FilterBar } from "../components/FilterBar";
import { LeaderboardTable, ValueText } from "../components/LeaderboardTable";
import { PhoneCards } from "../components/PhoneCards";
import { RankedBars } from "../components/charts/RankedBars";
import { Scatter } from "../components/charts/Scatter";
import { OriginBadge } from "../components/model-bits";
import { ScopeNote } from "../components/ScopeNote";
import { runtimeShort, seriesColor } from "../lib/series";
import { Direction, PageHead, Section } from "../components/ui";
import { tr } from "../lib/i18n";

export function SpeedCaveat() {
  return (
    <p className="note max-w-3xl">{tr("Time per clip comes from the accuracy runs and is measured inside each runtime: the FluidAudio and MLX workers time the model call, whisper.cpp starts whisper-cli for every clip, and CrispASR and the cloud APIs include an HTTP round trip (cloud: over the internet). Read those gaps as rough orders of magnitude. The Speed columns are the controlled comparison: local models only, timed one at a time on the same Mac mini (Speed M5) and, where measured, on a MacBook Pro with an M1 Pro (Speed M1).")}</p>
  );
}

function PhoneSpeedNote({ phone }: { phone: PhoneInfo }) {
  if (isCommunity(phone)) {
    return (
      <p className="note max-w-3xl">{tr("Measured by {people} on computers with this processor ({device}), on the processor alone. Each value is the middle one. The wait is for one 10 s clip with the model loaded.", { people: plural(phone.submissions ?? 0, "person", "people"), device: phoneLabel(phone) })}</p>
    );
  }
  if (isComputer(phone)) {
    return (
      <p className="note max-w-3xl">{cpuOnly(phone)
        ? tr("Measured on one computer, the {device}, on its processor alone, without the graphics card. Another computer gives other times. The wait is for one 10 s clip with the model loaded.", { device: phoneLabel(phone) })
        : phone.graphics
          ? tr("Measured on one computer, the {device}, on its graphics card. Another computer gives other times. The wait is for one 10 s clip with the model loaded.", { device: phoneLabel(phone) })
          : tr("Measured on one computer, the {device}. Another computer gives other times. The wait is for one 10 s clip with the model loaded.", { device: phoneLabel(phone) })}</p>
    );
  }
  return (
    <p className="note max-w-3xl">{phone.platform === "ios"
      ? tr("Measured on one phone, the {device}, charging by cable, with the measuring app open. Each model runs on the CPU, the GPU or through Core ML, as named in its row. Another phone gives other times. The wait is for one 10 s clip with the model loaded.", { device: phoneLabel(phone) })
      : tr("Measured on one phone, the {device}, on its CPU with the screen off and the phone on its charger. Another phone gives other times. The wait is for one 10 s clip with the model loaded.", { device: phoneLabel(phone) })}</p>
  );
}

/** "103 models have no phone values: 62 are cloud APIs, 41 were not measured on it." */
function missingText(count: number, computer: boolean, values: { cloud: number; local: number }): string {
  const all = { ...values, count: formatCount(count) };
  if (computer) {
    return count === 1
      ? tr("1 model has no values from this computer: {cloud} are cloud APIs, {local} were not measured on it.", all)
      : tr("{count} models have no values from this computer: {cloud} are cloud APIs, {local} were not measured on it.", all);
  }
  return count === 1
    ? tr("1 model has no phone values: {cloud} are cloud APIs, {local} were not measured on it.", all)
    : tr("{count} models have no phone values: {cloud} are cloud APIs, {local} were not measured on it.", all);
}

function hiddenText(hidden: string[], computer: boolean): string {
  const languages = listJoin(hidden.map(languageName));
  if (computer) {
    return hidden.length > 1
      ? tr("No error rates on this computer yet for {languages}, so their columns are left out.", { languages })
      : tr("No error rates on this computer yet for {languages}, so its column is left out.", { languages });
  }
  return hidden.length > 1
    ? tr("No error rates on this phone yet for {languages}, so their columns are left out.", { languages })
    : tr("No error rates on this phone yet for {languages}, so its column is left out.", { languages });
}

function PhoneNotes({ summary, phone, hidden }: { summary: Summary; phone: PhoneInfo; hidden: string[] }) {
  const { navigate } = useAppState();
  const { cloud, local } = withoutPhone(summary, phone);
  if (isCommunity(phone)) {
    return (
      <>
        <p className="mt-5 flex flex-wrap items-center gap-3 text-sm">
          <Link to={(s) => withView(s, "submit")} className="btn">{tr("Add your computer")}</Link>
        </p>
        <div className="note mt-4 flex max-w-3xl flex-col gap-1">
          <p>{tr("Speed, wait and memory come from people who measured their own computer, and each value is the middle one of at least three submissions. The error rates are ours: every submission uses the same model files.")}</p>
          <p>{tr("– : the model does not support the language. “not yet”: supported, but not measured so far.")}</p>
          <p>{tr("* Ran on fewer of the suites in scope, so the value is not directly comparable.")}</p>
        </div>
      </>
    );
  }
  const computer = isComputer(phone);
  const ios = phone.platform === "ios";
  const firstUses = Object.values(phone.entries).flatMap((entry) => entry.firstUse ?? []).map((ms) => Math.round(ms / 1000));
  const compared = Object.values(phone.entries).flatMap((entry) => Object.entries(entry.compared ?? {}).filter(([lang]) => !entry.wer[lang]).map(([, sample]) => sample));
  const incomplete = Object.values(phone.entries).filter((entry) => entry.speed == null);
  return (
    <>
      <p className="mt-5 flex flex-wrap items-center gap-3 text-sm">
        <span>
          {missingText(cloud + local, computer, { cloud, local })}</span>
        <button
          type="button"
          className="btn"
          onClick={() => navigate((s) => ({ ...s, device: "mac", sort: null, dir: null, metric: null }), { replace: true })}
        >{tr("Show them on the Mac")}</button>
        {computer && (
          <Link to={(s) => withView(s, "submit")} className="btn">{tr("Add your computer")}</Link>
        )}
      </p>
      <div className="note mt-4 flex max-w-3xl flex-col gap-1">
        {hidden.length > 0 && (
          <p>{hiddenText(hidden, computer)}</p>
        )}
        {computer ? (
          <p>{cpuOnly(phone)
            ? tr("Speed, wait and memory are from this computer, measured on the processor only.")
            : phone.graphics
              ? tr("Speed, wait and memory are from this computer, measured on the graphics card.")
              : tr("Speed, wait and memory are from this computer.")}{" "}
            {tr("The error rates are from our other runs of the same models.")}{" "}
            {phone.graphics ? tr("GPU memory is the graphics card's alone.") : tr("Memory leaves out model files that a runtime maps instead of loading, as CrispASR does.")}
          </p>
        ) : (<>
        <p>
          <Smartphone className="mr-1 inline size-3 align-[-0.08em]" aria-hidden="true" />{tr("Error rate computed on the phone. Without the icon it is the Mac's: a sample on the phone gave nearly the same texts. Speed, wait and memory are always the phone's.")}</p>
        </>)}
        <p>{computer
          ? tr("– : the model does not support the language. “not yet”: supported, but not measured so far.")
          : tr("– : the model does not support the language. “not yet”: supported, but not measured on the phone so far.")}</p>
        {compared.some(({ differs }) => differs) && <p>{tr("“differs”: in a sample of 20 to 30 clips, the error rate here is more than 0.5 points away from our full benchmark on the same clips. Left the rate here, right the full benchmark's.")}</p>}
        {compared.some(({ differs }) => !differs) && <p>{tr("“sample only”: the error rates are close, but the model file is another one, so the full benchmark's error rate is not shown as its own.")}</p>}
        {!computer && <p>{tr("Memory is counted differently on iPhones and Android phones, so compare it only between models on one phone.")}{" "}
          {ios
            ? tr("Here it is all memory iOS counts for the app, with what the GPU and the Neural Engine use.")
            : tr("Here it is the memory of the model and its runtime without the mapped model file.")}
        </p>}
        {firstUses.length > 0 && (
          <p>{tr("Core ML models take longer at their first use after installing, when iOS prepares them: {min} to {max} s here. “After idle” is without that.", { min: Math.min(...firstUses), max: Math.max(...firstUses) })}</p>
        )}
        {ios && <p>{tr("TypeWhisper for iOS can have other versions of these runtimes, and so other times.")}</p>}
        <p>{tr("* Ran on fewer of the suites in scope, so the value is not directly comparable.")}</p>
        {incomplete.map((entry) => (
          <p key={`${entry.name} ${entry.runtime}`}>
            {entry.name}: {emptyNote(entry)}.
          </p>
        ))}
      </div>
    </>
  );
}

export function LeaderboardView({ summary }: { summary: Summary }) {
  const { state, navigate } = useAppState();
  const { lang, tier, cat, origin, acc, deploy, tw, q } = state;
  const phone = selectedPhone(summary, state.device);
  const metricSelectId = useId();

  // Prices are for cloud APIs only, so the column goes when the table shows local models alone.
  const { columns, hidden } = useMemo(
    () =>
      phone
        ? withValues(summary, phone, phoneColumns(summary, phone, { lang, tier, cat, origin, acc }))
        : { columns: [...buildColumns(summary, { lang, tier, cat, origin, acc }), ...(deploy === "local" ? [] : [priceColumn()])], hidden: [] },
    [summary, phone, lang, tier, cat, origin, acc, deploy]
  );
  const hasPrice = columns.some((column) => column.metric === "price");
  const rows = useMemo(() => {
    if (phone) return phoneRows(summary, phone, columns, { tw, q });
    const ids = allModelIds(summary).filter((id) => matchesModelFilters(summary, id, { deploy, tw, q }));
    return buildRows(summary, ids, columns);
  }, [summary, phone, columns, deploy, tw, q]);

  const sortColumn = resolveColumn(columns, state.sort ?? "wer", lang);
  const dir: Dir = state.dir ?? betterFirst(sortColumn);
  const sorted = useMemo(() => sortRows(rows, sortColumn, dir), [rows, sortColumn, dir]);

  // The charts follow ?metric=, else the sorted column.
  const chartColumn = resolveColumn(columns, state.metric ?? state.sort ?? "wer", lang);
  const werColumns = columns.filter((column) => column.metric === "wer");
  const scatterColumn = werColumns.find((column) => column.lang === chartColumn.lang) ?? werColumns[0];
  const msColumn = columns.find((column) => column.metric === (phone ? "wait" : "ms"));

  // The comparison is between Mac results.
  const picked = phone ? [] : state.models;
  const togglePick = (id: string) =>
    navigate(
      (s) => ({
        ...s,
        models: s.models.includes(id) ? s.models.filter((model) => model !== id) : [...s.models, id].slice(0, MAX_COMPARE),
      }),
      { replace: true }
    );

  const onSort = (column: Column) => {
    const preferred = betterFirst(column);
    if (column.id === sortColumn.id) {
      const next: Dir = dir === "asc" ? "desc" : "asc";
      navigate((s) => ({ ...s, sort: column.id, dir: next === preferred ? null : next }), { replace: true });
    } else {
      navigate((s) => ({ ...s, sort: column.id, dir: null, metric: null }), { replace: true });
    }
  };

  const openModel = (id: string) => {
    const model = phone ? phone.entries[id]?.modelId : id;
    if (model) navigate((s) => withView(s, "model", { model }));
  };

  const scatterPoints =
    scatterColumn && msColumn
      ? rows
          .filter((row) => row.values[scatterColumn.id]?.v != null && (row.values[msColumn.id]?.v ?? 0) > 0)
          .map((row) => ({
            id: row.id,
            label: row.meta.short,
            x: row.values[msColumn.id].v as number,
            y: row.values[scatterColumn.id].v as number,
            emphasis: row.meta.tw.status === "engine",
            color: picked.includes(row.id) ? seriesColor(picked.indexOf(row.id)) : undefined,
            pin: Boolean(row.meta.tw.isDefault),
            partial: row.values[scatterColumn.id].missing.length > 0,
            faint: row.values[scatterColumn.id].outside,
            detail: `${row.meta.org} · ${phone ? row.meta.runtime : runtimeShort(row.id, row.meta)}`,
          }))
      : [];

  const barData = sortRows(rows, chartColumn, betterFirst(chartColumn))
    .filter((row) => row.values[chartColumn.id]?.v != null)
    .map((row) => ({
      id: row.id,
      label: phone ? row.meta.name : row.meta.short,
      sub: phone && row.meta.short !== row.meta.name ? row.meta.short.slice(row.meta.name.length + 2, -1) : undefined, // "Name (sub)"
      model: phone ? (row.phone?.modelId ?? null) : row.id,
      v: row.values[chartColumn.id].v as number,
      emphasis: row.meta.tw.status === "engine",
      picked: picked.includes(row.id),
      swatch: picked.includes(row.id) ? seriesColor(picked.indexOf(row.id)) : undefined,
      muted: row.values[chartColumn.id].outside,
      partial: row.values[chartColumn.id].missing.length > 0,
      note: row.values[chartColumn.id].outside
        ? tr("not trained for this language")
        : row.values[chartColumn.id].missing.length
          ? tr("ran on fewer suites")
          : chartColumn.metric === "price"
            ? row.values[chartColumn.id].detail
            : undefined,
    }));

  // Leaders: the most accurate model per language under the current filters. Among a handful of
  // models on a device, "lowest" would say more than was measured.
  const leaders = (phone && Object.keys(phone.entries).length < 5 ? [] : werColumns)
    .map((column) => {
      const best = sortRows(rows, column, "asc").find((row) => row.values[column.id]?.v != null && !row.values[column.id].missing.length);
      return best ? { column, row: best } : null;
    })
    .filter((leader): leader is NonNullable<typeof leader> => leader !== null);

  const modelCount = Object.keys(summary.models).length;
  const clipCount = Object.values(summary.suites).reduce((sum, suite) => sum + suite.clips, 0);
  const languages = [...new Set(Object.values(summary.suites).map((suite) => suite.language))].filter((l) => l !== "auto");
  const chartUnit = METRICS[chartColumn.metric].unit;
  const scatterLang = scatterColumn?.lang ? languageName(scatterColumn.lang) : "";

  return (
    <>
      <PageHead
        label={tr("Speech-to-text benchmark")}
        title={tr("Speech models, measured for dictation.")}
        lede={
          <>
            {tr("{modelCount} models on the same {clipCount} clips in {languages}: word errors, punctuation, numbers, speed and the price of the cloud APIs. Open any model or suite to read the transcripts behind the scores.", { modelCount, clipCount: formatCount(clipCount), languages: listJoin(languages.map(languageName)) })}</>
        }
        meta={
          <>
            <span>{tr("Latest run {date}", { date: formatDate(latestRun(summary)) })}</span>
            <span aria-hidden="true">·</span>
            <span>{plural(modelCount, "result file")}</span>
            <span aria-hidden="true">·</span>
            <a className="link" href="https://github.com/TypeWhisper/typewhisper-benchmark/tree/main/visualizer/public/data/results">{tr("Raw results on GitHub")}</a>
          </>
        }
      />

      <FilterBar summary={summary} controls={[...(summary.phones && Object.keys(summary.phones).length ? (["device"] as const) : []), "lang", "tier", "cat", "origin", "acc", ...(phone ? [] : (["deploy"] as const)), "tw", "q"]} />

      <div className={leaders.length > 0 ? "wrap pt-4" : "wrap pt-4 pb-8"}>
        <ScopeNote />
      </div>

      {leaders.length > 0 && (
        <div className="wrap mt-8">
          <ul className="grid grid-cols-1 border-t border-hairline sm:grid-cols-2 lg:grid-cols-4" aria-label={tr("Most accurate per language")}>
            {leaders.map(({ column, row }) => (
              <li key={column.id} className="border-b border-hairline py-4 sm:pr-6 lg:border-b-0">
                <p className="meta uppercase">{tr("Lowest WER")} · {column.lang ? languageName(column.lang) : ""}</p>
                <p className="mt-1.5 text-[1.75rem] leading-none font-semibold tracking-[-0.02em]">
                  <ValueText summary={summary} column={column} value={row.values[column.id]} />
                </p>
                {row.phone && !row.phone.modelId ? (
                  <span className="mt-1.5 inline-block text-sm text-muted">{row.meta.name}</span>
                ) : (
                  <Link
                    to={(s) => withView(s, "model", { model: row.phone?.modelId ?? row.id })}
                    className="mt-1.5 inline-block text-sm text-muted hover:text-accent hover:underline"
                  >
                    {row.meta.name}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="wrap py-16 text-center">
          <p className="text-lg font-semibold">{tr("No model matches these filters.")}</p>
          <p className="mt-2 text-sm text-muted">{tr("Clear the search or pick another runtime or TypeWhisper filter.")}</p>
        </div>
      ) : (
        <>
          <Section
            id="charts"
            title={tr("Accuracy and speed")}
            lede={
              <>{tr("Each dot is a model. Blue dots are engines TypeWhisper ships; the line joins the models that nothing beats on both accuracy and speed.")}</>
            }
          >
            <div className="grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
              <figure className="min-w-0">
                <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <span>
                    <span className="block text-[0.9375rem] font-semibold">{phone
                      ? tr("WER{lang} against the wait for a 10 s clip", { lang: scatterLang ? ` (${scatterLang})` : "" })
                      : tr("WER{lang} against time per clip", { lang: scatterLang ? ` (${scatterLang})` : "" })}
                    </span>
                    <span className="note">{tr("Bottom left is better: fewer errors, less time.")}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-3 text-xs text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="swatch" style={{ background: "var(--mark)" }} aria-hidden="true" />{tr("TypeWhisper engine")}</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="swatch" style={{ background: "var(--mark-quiet)" }} aria-hidden="true" />{tr("Other model")}</span>
                    {scatterPoints.some((point) => point.partial) && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="swatch border-[1.75px] border-[color:var(--mark-quiet)] bg-transparent" aria-hidden="true" />{tr("Fewer suites")}</span>
                    )}
                    {picked.length > 0 && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="swatch border-2 border-[color:var(--s1)] bg-transparent" aria-hidden="true" />{tr("Picked")}</span>
                    )}
                  </span>
                </figcaption>
                {scatterColumn && msColumn ? (
                  <Scatter
                    points={scatterPoints}
                    xLabel={`${phone ? tr("wait for a 10 s clip") : tr("ms per clip")} (${tr("log scale")}) · ${tr("lower is better")}`}
                    yLabel={`WER ${scatterColumn.lang?.toUpperCase() ?? ""} · ${tr("lower is better")}`}
                    formatX={(value) => (value >= 1000 ? `${localNumber(value / 1000)} s` : `${localNumber(value)} ms`)}
                    formatY={(value) => formatPercent(value, Number.isInteger(Math.round(value * 1000) / 10) ? 0 : 1)}
                    formatXValue={(value) => (phone ? formatUnit("s", value) : `${formatUnit("ms", value)} ms`)}
                    formatYValue={(value) => formatUnit("pct", value)}
                    onOpen={openModel}
                    ariaLabel={phone
                      ? tr("WER in {lang} against the wait for a 10 s clip for {count} models", { lang: scatterLang, count: scatterPoints.length })
                      : tr("WER in {lang} against milliseconds per clip for {count} models", { lang: scatterLang, count: scatterPoints.length })}
                  />
                ) : (
                  <p className="text-sm text-muted">{tr("No WER suites in this scope.")}</p>
                )}
                <div className="mt-4">
                  {phone ? <PhoneSpeedNote phone={phone} /> : <SpeedCaveat />}
                </div>
              </figure>

              <figure className="min-w-0">
                <figcaption className="mb-3 flex flex-wrap items-end justify-between gap-3">
                  <div className="field">
                    <label htmlFor={metricSelectId}>{tr("Ranked by")}</label>
                    <select
                      id={metricSelectId}
                      className="select"
                      value={chartColumn.id}
                      onChange={(event) => navigate((s) => ({ ...s, metric: event.target.value }), { replace: true })}
                    >
                      {columns.map((column) => (
                        <option key={column.id} value={column.id}>
                          {column.label}
                          {column.lang && lang !== "all" ? ` (${column.lang.toUpperCase()})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Direction better={METRICS[chartColumn.metric].better} />
                </figcaption>
                <p className="note mb-4">{chartColumn.help}</p>
                <RankedBars
                  data={barData}
                  format={(value) => formatUnit(chartUnit, value)}
                  scale={chartScale(chartUnit)}
                  max={chartMax(chartColumn.metric)}
                  limit={15}
                  ariaLabel={tr("Models ranked by {label}", { label: chartColumn.label })}
                />
                {(barData.some((datum) => datum.partial) || barData.some((datum) => datum.muted)) && (
                  <p className="note mt-3">
                    {barData.some((datum) => datum.partial) && tr("* Ran on fewer of these suites, so not directly comparable. ")}
                    {barData.some((datum) => datum.muted) && tr("Faded: not trained for this language.")}
                  </p>
                )}
              </figure>
            </div>
          </Section>

          <Section
            id="table"
            title={phone ? tr("{models} on {device}", { models: plural(rows.length, "model"), device: { ios: tr("the iPhone"), android: tr("the Android phone"), windows: "Windows", linux: "Linux", mac: tr("the Mac") }[phone.platform] }) : tr("All models")}
            lede={
              phone ? (
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="flex items-start gap-1.5">
                    {isComputer(phone) ? <Cpu className="mt-1 size-4 flex-none" aria-hidden="true" /> : <Smartphone className="mt-1 size-4 flex-none" aria-hidden="true" />}
                    {phoneLabel(phone)}
                  </span>
                  {cpuOnly(phone) && <span className="badge" title={tr("Measured on the processor, without the graphics card")}>{tr("CPU only")}</span>}
                  {phone.graphics && <span className="badge" title={tr("Measured on the graphics card with CUDA")}>GPU, CUDA</span>}
                  <OriginBadge submissions={phone.submissions} />
                </span>
              ) : (
              <>{tr("Sort by any column. Tick models to compare them side by side. Blue bold marks the best value in a column.")}</>
              )
            }
          >
            {phone && (
              <div className="sm:hidden">
                <PhoneCards summary={summary} rows={sorted} columns={columns} sortColumn={sortColumn} dir={dir} onSort={onSort} computer={isComputer(phone)} />
              </div>
            )}
            <div className={phone ? "hidden sm:block" : undefined}>
            <LeaderboardTable
              summary={summary}
              rows={sorted}
              columns={columns}
              sortColumn={sortColumn}
              dir={dir}
              onSort={onSort}
              picked={picked}
              onTogglePick={phone ? undefined : togglePick}
              caption={tr("Speech-to-text models sorted by {label}", { label: sortColumn.label })}
            />
            </div>
            {phone ? <PhoneNotes summary={summary} phone={phone} hidden={hidden} /> : <div className="note mt-4 flex flex-col gap-1">
              <p>{tr("* Ran on fewer of the suites in scope than other models, so the value is not directly comparable.")}</p>
              <p>{tr("Grey values: the model is not trained for that language. – : skipped (language not supported) or not run.")}</p>
              {hasPrice && (
                <p>{tr("$/audio h: list price per hour of audio of the cloud APIs, from their price pages; hover a price for the billing details. Local models run on your device and have no price per hour.")}</p>
              )}
            </div>}
          </Section>
        </>
      )}
    </>
  );
}
