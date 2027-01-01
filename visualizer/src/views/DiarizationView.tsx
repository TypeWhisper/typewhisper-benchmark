import clsx from "clsx";
import { useState } from "react";
import { useAppState } from "../lib/app-state-context";
import {
  DIARIZATION_REFS,
  DIARIZATION_SETS,
  PLATFORMS,
  type DiarizationRef,
  type DiarizationSetKey,
  type Platform,
} from "../lib/url-state";
import {
  GROUP_INFO,
  PLATFORM_NAMES,
  REFERENCE_INFO,
  percent,
  rankEntries,
  referenceFor,
  share,
  useDiarization,
  type DiarizationEntry,
  type DiarizationGroup,
  type DiarizationReferenceId,
} from "../data/diarization";
import { Direction, Loading, Notice, PageHead, Section } from "../components/ui";
import { rich, tr } from "../lib/i18n";
import { decimal, dollars } from "../lib/format";
import { inSentence } from "../data/metrics";

function Segmented<T extends string>(props: {
  label: string;
  value: T;
  options: readonly T[];
  name: (value: T) => string;
  title?: (value: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <div className="field">
      <span className="meta">{props.label}</span>
      <div className="segmented" role="group" aria-label={props.label}>
        {props.options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={props.value === option}
            title={props.title?.(option)}
            onClick={() => props.onChange(option)}
          >
            {props.name(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

function engineLabel(entry: DiarizationEntry) {
  return (
    <>
      <span className="font-medium text-fg">{entry.engineName}</span>
      {entry.shipped && <span className="badge badge-accent ml-2 align-middle">{tr("In TypeWhisper")}</span>}
      <span className="meta block font-normal">
        {PLATFORM_NAMES[entry.platform]} · {entry.runtime}
      </span>
    </>
  );
}

function RankTable({ entries, group, reference }: { entries: DiarizationEntry[]; group: DiarizationGroup; reference: DiarizationReferenceId }) {
  return (
    <div className="table-scroll -mx-[var(--gutter)] px-[var(--gutter)]">
      <table className="data-table min-w-[64rem]">
        <thead>
          <tr>
            <th scope="col" className="sticky-col">{tr("Engine")}</th>
            <th scope="col" className="num" title={tr("Diarization error rate: missed speech + false alarm + speaker confusion, over reference speech")}>{"DER"}{" "}<Direction better="lower" short />
            </th>
            <th scope="col" className="num" title={tr("Reference speech the engine gave to the wrong person")}>{tr("Confusion")}</th>
            <th scope="col" className="num" title={tr("Reference speech the engine did not mark as speech")}>{tr("Missed")}</th>
            <th scope="col" className="num" title={tr("Speech the engine marked where nobody spoke")}>{tr("False alarm")}</th>
            <th scope="col" className="num" title={tr("DER without 0.25 s on each side of every reference boundary")}>{tr("DER ±0.25 s")}</th>
            <th scope="col" className="num" title={tr("Files whose number of speakers the engine got exactly right")}>{tr("Speaker count")}</th>
            <th
              scope="col"
              className="num"
              title={tr("Audio seconds per second of processing on the machine below; compare within one machine. Cloud APIs: from starting the upload to the result")}
            >{tr("Speed")}</th>
            <th scope="col" className="num" title={tr("Pay-as-you-go list price per audio hour with speaker labels, at the time of the run")}>{tr("Price/h")}</th>
            <th scope="col">{tr("Machine")}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const summary = entry.summary[group]!;
            const scores = summary.scores[reference]!;
            const c = scores.collar0;
            return (
              <tr key={entry.id}>
                <th scope="row" className="sticky-col font-sans text-[0.875rem] tracking-normal normal-case">
                  {engineLabel(entry)}
                </th>
                <td className="num font-medium">{percent(c.der)}</td>
                <td className="num">{percent(share(c.confusion, c.total))}</td>
                <td className="num">{percent(share(c.missed, c.total))}</td>
                <td className="num">{percent(share(c.falseAlarm, c.total))}</td>
                <td className="num">{percent(scores.collar25.der)}</td>
                <td className="num">
                  {Math.round(summary.speakerCountAccuracy * summary.files)}/{summary.files}
                </td>
                <td className="num">{summary.speedFactor ? `${Math.round(summary.speedFactor)}×` : "–"}</td>
                <td className="num">{summary.costPerAudioHourUsd != null ? dollars(decimal(summary.costPerAudioHourUsd, 2)) : "–"}</td>
                <td className="meta min-w-56 normal-case">
                  {entry.platform === "cloud" ? (
                    entry.machine.accelerator
                  ) : (
                    <>
                      {entry.machine.chip}
                      {entry.machine.accelerator ? ` · ${entry.machine.accelerator}` : ""}
                    </>
                  )}
                  {summary.failed ? <span className="block text-[color:var(--squiggle)]">{tr("{failed} failed", { failed: summary.failed })}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FileTable({ entries, group, reference }: { entries: DiarizationEntry[]; group: DiarizationGroup; reference: DiarizationReferenceId }) {
  const files = entries[0]?.items.filter((item) => item.group === group) ?? [];
  const byEntry = new Map(entries.map((entry) => [entry.id, new Map(entry.items.map((item) => [item.id, item]))]));
  return (
    <div className="table-scroll -mx-[var(--gutter)] px-[var(--gutter)]">
      <table className="data-table" style={{ minWidth: `${16 + entries.length * 8}rem` }}>
        <thead>
          <tr>
            <th scope="col" className="sticky-col">{tr("File")}</th>
            {entries.map((entry) => (
              <th key={entry.id} scope="col" className="num max-w-40 whitespace-normal" title={`${entry.engineName} · ${PLATFORM_NAMES[entry.platform]}`}>
                {entry.engineName}
                <span className="meta block font-normal">{PLATFORM_NAMES[entry.platform]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {files.map((file) => {
            const values = entries.map((entry) => byEntry.get(entry.id)?.get(file.id));
            const ders = values.map((item) => item?.scores[reference]?.collar0.der ?? Infinity);
            const best = Math.min(...ders);
            return (
              <tr key={file.id}>
                <th scope="row" className="sticky-col font-sans text-[0.875rem] tracking-normal normal-case">
                  {file.id.replace(/^(ami|synthetic)\//, "").replace(/\/(array|headset)$/, "")}
                  <span className="meta block font-normal">
                    {tr("{minutes} min · {count} speakers · {language}", { minutes: decimal(file.audioSeconds / 60, 1), count: file.speakers.reference, language: file.language })}
                  </span>
                </th>
                {values.map((item, index) => {
                  const score = item?.scores[reference]?.collar0;
                  return (
                    <td key={entries[index].id} className={clsx("num", ders[index] === best && "font-semibold text-accent")}>
                      {item?.error ? (
                        <span className="text-[color:var(--squiggle)]" title={item.error}>{tr("failed")}</span>
                      ) : (
                        <>
                          {percent(score?.der)}
                          <span
                            className={clsx("meta block font-normal", item && item.speakers.found !== item.speakers.reference && "text-[color:var(--squiggle)]")}
                            title={tr("Speakers found / in the reference")}
                          >
                            {item ? tr("{found}/{reference} spk", { found: item.speakers.found, reference: item.speakers.reference }) : "–"}
                          </span>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function DiarizationView() {
  const { state, navigate } = useAppState();
  const [attempt, setAttempt] = useState(0);
  const data = useDiarization(attempt);
  const group = state.dset as DiarizationGroup;
  const reference = referenceFor(group, state.dref);

  const controls = (
    <div className="mt-6 flex flex-wrap items-end gap-4">
      <Segmented<DiarizationSetKey>
        label={tr("Audio")}
        value={state.dset}
        options={DIARIZATION_SETS}
        name={(value) => GROUP_INFO[value].short}
        title={(value) => GROUP_INFO[value].name}
        onChange={(dset) => navigate((s) => ({ ...s, dset }), { replace: true })}
      />
      {group !== "synthetic" && (
        <Segmented<DiarizationRef>
          label={tr("AMI reference")}
          value={state.dref}
          options={DIARIZATION_REFS}
          name={(value) => REFERENCE_INFO[value].name}
          title={(value) => REFERENCE_INFO[value].about}
          onChange={(dref) => navigate((s) => ({ ...s, dref }), { replace: true })}
        />
      )}
      <Segmented<Platform>
        label={tr("Platform")}
        value={state.os}
        options={PLATFORMS}
        name={(value) => (value === "all" ? tr("All") : PLATFORM_NAMES[value])}
        onChange={(os) => navigate((s) => ({ ...s, os }), { replace: true })}
      />
    </div>
  );

  let body;
  if (data.status === "loading") body = <div className="wrap"><Loading label={tr("Loading diarization results")} /></div>;
  else if (data.status === "error") {
    body = (
      <div className="wrap">
        <Notice tone="warn">{tr("Could not load the diarization results: {error}", { error: data.error })}</Notice>
        <button type="button" className="btn mt-4" onClick={() => setAttempt((value) => value + 1)}>{tr("Try again")}</button>
      </div>
    );
  } else {
    const entries = rankEntries(
      data.data.reports.filter((entry) => state.os === "all" || entry.platform === state.os),
      group,
      reference
    );
    body = entries.length ? (
      <>
        <Section
          id="diarization-rank"
          title={GROUP_INFO[group].name}
          lede={
            <>
              {GROUP_INFO[group].about}{" "}
              {tr("Scored against the {name} reference: {about}", { name: inSentence(REFERENCE_INFO[reference].name), about: REFERENCE_INFO[reference].about })}
            </>
          }
        >
          <RankTable entries={entries} group={group} reference={reference} />
        </Section>
        <Section id="diarization-files" title={tr("Per file")} lede={tr("DER per file, best value highlighted; below it the speakers found and in the reference.")}>
          <FileTable entries={entries} group={group} reference={reference} />
        </Section>
      </>
    ) : (
      <div className="wrap">
        <Notice>{tr("No diarization results for this selection yet.")}</Notice>
      </div>
    );
  }

  return (
    <>
      <PageHead
        label={tr("Speaker diarization")}
        title={tr("Who spoke when.")}
        lede={tr("Diarization engines that TypeWhisper ships or could ship, on macOS, Windows and iOS, and speech-to-text APIs with speaker labels, run over the same meetings and conversations and scored by the same code. Speaker confusion matters most for a transcript: it is the speech given to the wrong person.")}
      >
        {controls}
      </PageHead>
      {body}
      <Section id="diarization-method" title={tr("Method")}>
        <div className="prose-sm max-w-3xl space-y-3 text-muted">
          <p>{tr("DER as in pyannote.metrics: overlapping speech counts, only the annotated region (UEM) of an AMI meeting is scored, speakers are mapped one to one for the most shared time. A group pools its files: summed error time over summed reference speech. A failed file counts as all speech missed.")}</p>
          <p>{tr("AMI has two reference conventions, and an engine trained on one scores better on it, so both are shown. Speed is audio seconds per second of processing on that platform's machine and only compares engines on one machine.")}</p>
          <p>{tr("Cloud APIs get the 16 kHz WAV with speaker labels turned on and no speaker count. Their turns join one speaker's consecutive words across pauses of up to 0.5 s. An API gives each moment to one speaker and leaves out words it cannot make out: on the table microphone against the forced-alignment reference, 16 to 24% of the speech counts as missed for the APIs and 5 to 14% for the local engines, which mark regions. Compare the APIs with the local engines by speaker confusion rather than DER. They run the table microphone and the synthetic conversations, not the headset mix. Their speed runs from starting the upload to the result, and the price is the pay-as-you-go list price with speaker labels at the time of the run.")}</p>
          <p>{rich("The set, the hypothesis files of every platform and the scorer are in <a>bench/diarization</a>.", { a: (c) => <a className="underline hover:text-fg" href="https://github.com/TypeWhisper/typewhisper-benchmark/tree/main/bench/diarization">{c}</a> })}</p>
        </div>
      </Section>
    </>
  );
}
