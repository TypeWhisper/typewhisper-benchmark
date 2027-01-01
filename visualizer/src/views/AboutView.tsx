import type { ReactNode } from "react";
import { Link } from "../lib/app-state";
import { DEFAULT_STATE, withView, type AppState } from "../lib/url-state";
import type { Summary } from "../data/types";
import { PageHead } from "../components/ui";
import { hasKey } from "../data/links";
import { USD_PER_EUR } from "../data/prices";
import { dollars, localNumber } from "../lib/format";
import { rich, tr } from "../lib/i18n";

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-4 border-t border-hairline py-8 md:grid-cols-[14rem_minmax(0,1fr)]">
      <h2 className="text-[1.0625rem] font-semibold">{title}</h2>
      <div className="flex max-w-[46rem] flex-col gap-3 text-[0.9375rem] leading-relaxed text-muted [&_strong]:font-medium [&_strong]:text-fg">
        {children}
      </div>
    </section>
  );
}

const PARAMS: Array<[string, string, string]> = [
  ["view", tr("leaderboard · compare · model · suite · models · suites · about · submit"), "leaderboard"],
  ["models", tr("Up to six model ids, comma-separated: compared, or highlighted elsewhere"), "–"],
  ["model", tr("One model id (model page)"), "–"],
  ["suite", tr("Suite id, e.g. clean-speech-mls-de (suite page, transcripts)"), "–"],
  ["clip", tr("Clip id inside the suite, e.g. de-clean-01"), "–"],
  ["lang", tr("all · en · de · ru · auto"), "all"],
  ["tier", tr("core · diagnostic · all"), "core"],
  ["cat", tr("Suite category, e.g. noisy-environment"), tr("every category")],
  ["origin", tr("all · public (real recordings) · synthetic"), "all"],
  ["acc", tr("1 includes the accented-speech suites"), tr("left out")],
  ["deploy", tr("all · local · cloud"), "all"],
  ["tw", tr("all · engine · candidate (TypeWhisper status)"), "all"],
  ["q", tr("Model search text"), "–"],
  ["sort", tr("Column: wer, cer, punct, fmt, digits, terms, ms, rtf, speed, speed-m1, price; with lang=all also wer-en, punct-de, …"), "WER"],
  ["dir", tr("asc · desc, only when not best-first"), tr("best first")],
  ["metric", tr("Metric of the ranked chart (same ids as sort)"), tr("the sort column")],
  ["group", tr("suite · category (compare breakdown)"), "suite"],
];

const EXAMPLES: Array<{ label: string; to: (s: AppState) => AppState }> = [
  {
    label: tr("Parakeet Ultra vs. Cohere Transcribe 2 vs. Granite 5.0 2B on German, ordered by WER"),
    to: () =>
      withView({ ...DEFAULT_STATE }, "compare", {
        models: ["fluidaudio:parakeet-ultra", "crispasr:cohere-transcribe-2.0-q5_k", "mlx-audio:granite-speech-5.0-2b"],
        lang: "de",
        sort: "wer",
      }),
  },
  {
    label: tr("German leaderboard, TypeWhisper engines only, ranked by punctuation"),
    to: () => ({ ...DEFAULT_STATE, lang: "de", tw: "engine", metric: "punct" }),
  },
  {
    label: tr("One clip of the MLS German suite with every model's transcript"),
    to: () => withView({ ...DEFAULT_STATE }, "suite", { suite: "clean-speech-mls-de", clip: "mls-de-3588_1614_000001" }),
  },
  {
    label: tr("Parakeet Ultra's page with its Common Voice English transcripts"),
    to: () => withView({ ...DEFAULT_STATE }, "model", { model: "fluidaudio:parakeet-ultra", suite: "clean-speech-commonvoice-en" }),
  },
];

export function AboutView({ summary }: { summary: Summary }) {
  const examples = EXAMPLES.filter((example) => {
    const target = example.to(DEFAULT_STATE);
    return (
      [...target.models, ...(target.model ? [target.model] : [])].every((id) => hasKey(summary.models, id)) &&
      (!target.suite || summary.suites[target.suite])
    );
  });
  return (
    <>
      <PageHead
        label={tr("Method")}
        title={tr("How the numbers are made.")}
        lede={tr("Every model transcribes the same clips; the runner scores each transcript against its reference and stores one result file per model. This site pools those files at build time. Your voice, your microphone and your vocabulary can lead to other results.")}
      />
      <div className="wrap">
        <Block title={tr("Word error rate")}>
          <p>
            {rich("<strong>WER</strong> counts substituted, missing and extra words against the reference, divided by the reference's word count. It is <strong2>normalized</strong2>: case and punctuation are ignored and digits are spelled out before the comparison, so “352” matches “three hundred fifty-two”. A wrong number therefore counts per spelled-out word: “352” against “353” is one substitution among four words. This holds in English, German, French, Spanish, Italian and Dutch; Russian and Portuguese compare digits as written. <strong3>CER</strong3> does the same per character. Lower is better.", { strong: (c) => <strong>{c}</strong>, strong2: (c) => <strong>{c}</strong>, strong3: (c) => <strong>{c}</strong> })}</p>
          <p>{rich("A language's WER pools the clips of its <strong>core suites</strong> (mean over clips, not over suites). Models that ran fewer of those suites are marked with an asterisk, because their average covers different clips.", { strong: (c) => <strong>{c}</strong> })}</p>
          <p>{rich("The <strong>accented-speech</strong> suites are left out by default. Their references do not match the audio (found in PR #4 and #6), so every model scores about 90% there. Include them with the checkbox, or <code>acc=1</code> in a link, to reproduce the WER columns of the PR tables.", { strong: (c) => <strong>{c}</strong>, code: (c) => <code className="font-mono text-fg">{c}</code> })}</p>
        </Block>
        <Block title={tr("Dictation scores")}>
          <p>
            {rich("<strong>Punct</strong>: the punctuation score on the Punctuation & Formatting suite of that language. <strong2>CV-EN fmt</strong2>: the formatting score (case, punctuation, digits) on Common Voice English, real voices with formatted references. Higher is better.", { strong: (c) => <strong>{c}</strong>, strong2: (c) => <strong>{c}</strong> })}</p>
          <p>
            {rich("<strong>Digits</strong>: the share of Number Formatting clips in which every number of the reference (“2,400”, “2:30”, “15th”) appears exactly as written there, as a whole number: “4322” does not count inside “43220”. The groups of a phone number may be written without their spaces. The normalized WER forgives spelled-out numbers; this shows what a dictation user would see. PR #11 matched substrings, so a few values here are lower than in its table; PR #10 used a different definition.", { strong: (c) => <strong>{c}</strong> })}</p>
          <p>
            {rich("<strong>Terms</strong>: on the medical suites, the share of each clip's medical terms (drug names, diagnoses, procedures, lab values) that the transcript contains as whole words, after the same normalization as the WER. A hyphen counts as a space (“Thorax CT”), but a misspelled or split term does not (“Biso Prolol”). One wrong drug name costs a single word of WER but matters far more in a doctor's letter.", { strong: (c) => <strong>{c}</strong> })}</p>
          <p>{tr("On the legal suites the key terms are legal terms (Verjährungsfrist, in dubio pro reo) and norm citations. A citation counts whether it is written or spelled out: “§ 823 Abs. 1 BGB” equals “Paragraf 823 Absatz 1 BGB”, “i. V. m.” equals “in Verbindung mit”, and the WER uses the same rule. A transcript that has neither “§” nor “Paragraf” (or “Paragraph”) loses the whole citation. The English, French, Spanish, Italian and Dutch suites follow the same idea: “§ 1983” equals “Section 1983”, “art. 1240” equals “article 1240”, “al. 2” equals “alinéa 2”, “co. 1” equals “comma 1”, “art. 6:162 BW” equals “artikel 6 162 BW”.")}</p>
        </Block>
        <Block title={tr("Speed")}>
          <p>
            {rich("<strong>ms/clip</strong> is the mean time per clip over all of a model's clips; <strong2>RTF</strong2> divides processing time by audio length. Both are measured inside each runtime: the FluidAudio and MLX workers time the model call after loading, whisper.cpp starts whisper-cli and reloads the model for every clip, CrispASR is timed over a local HTTP round trip, and the cloud APIs include the network.", { strong: (c) => <strong>{c}</strong>, strong2: (c) => <strong>{c}</strong> })}</p>
          <p>{tr("Compare these within a runtime with confidence, and across runtimes as rough orders of magnitude. Local models ran on Apple silicon (an M5 Pro in the recent runs).")}</p>
          <p>
            {rich("<strong>Speed</strong> is a separate, controlled measurement of local models, like the speed factor of Artificial Analysis: seconds of audio transcribed per second (higher is better). Every model transcribes the same 30 English clips, ten each of 3–6.5 s, 8–12 s and 12.5–20 s, on one reference machine, a Mac mini with an M5 Pro and 48 GB (<strong2>Speed M5</strong2>). <strong3>Speed M1</strong3> repeats the measurement on a MacBook Pro with an M1 Pro and 16 GB, to show what an older laptop gets; it runs on the power adapter with Low Power Mode off, and models that need more memory than 16 GB are left out. Models run one at a time and one clip at a time, never next to another benchmark, and only once the machine is idle. After loading the model and three untimed warm-up clips, three timed passes run over the set; each clip counts with its median time. Times are wall-clock from handing the audio file to the runtime until the text comes back, the same for every runtime. Hover a value for the median time of a short, medium and long clip, which is what a dictation waits for. Cloud APIs are not measured, and neither are whisper.cpp and Apple Speech, which this harness starts anew for every clip.", { strong: (c) => <strong>{c}</strong>, strong2: (c) => <strong>{c}</strong>, strong3: (c) => <strong>{c}</strong> })}</p>
        </Block>
        <Block title={tr("Community results")}>
          <p>{rich("Anyone can measure a Windows or Linux computer and <link>send the result</link>. These devices carry the mark Community, the others are measured by TypeWhisper. A model appears on a community device from three submissions on, with the middle value of each number. Submissions count together when the system, the processor and its number of threads are the same.", { link: (c) => <Link to={(s) => withView(s, "submit")} className="link">{c}</Link> })}</p>
          <p>{tr("They hold speed, wait, memory and heat only. A check compares the model files, the texts and the times before we take one. Error rates are always the ones we measured with the same model files.")}</p>
        </Block>
        <Block title={tr("Price")}>
          <p>
            {rich("<strong>$/audio h</strong> is the list price of a cloud API per hour of audio, pay as you go, from the provider's price page; the model page links it. Prices in euros are converted at {rate} per euro. Where a provider bills differently, hover the price: realtime APIs that bill the time a session is open, Groq's 10 s minimum per request, promotional prices and the plan a price belongs to. Local models run on your device and have no price per hour.", { strong: (c) => <strong>{c}</strong>, rate: dollars(localNumber(USD_PER_EUR)) })}</p>
          <p>{tr("Prices change more often than scores. Each one carries the month it was read, so check the price page before you budget with it.")}</p>
        </Block>
        <Block title={tr("Runs and transcripts")}>
          <p>{tr("Some models ran every clip three times, most once. Scores average all runs; the transcript explorers show the first run. Transcript marks compare words after lowercasing and removing punctuation, so they can flag a few differences the normalized WER forgives.")}</p>
          <p>{tr("Model facts (maker, size, license, TypeWhisper status) are maintained by hand. Models added to the benchmark later appear automatically, with a name derived from their id until someone describes them.")}</p>
        </Block>
        <Block title={tr("Share links")}>
          <p>{rich("Every view lives in the address bar, so copying the address shares exactly what you see. Model ids are <code>provider:model</code>, as in the result file names (<code2>fluidaudio_parakeet-ultra.json</code2> → <code3>fluidaudio:parakeet-ultra</code3>). Unknown values fall back to the defaults, and a model id that is not in the data is skipped with a note.", { code: (c) => <code className="font-mono text-fg">{c}</code>, code2: (c) => <code className="font-mono text-fg">{c}</code>, code3: (c) => <code className="font-mono text-fg">{c}</code> })}</p>
          <ul className="flex flex-col gap-2">
            {examples.map((example) => (
              <li key={example.label}>
                <Link to={example.to} className="link">
                  {example.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="table-scroll mt-2">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{tr("Parameter")}</th>
                  <th scope="col">{tr("Values")}</th>
                  <th scope="col">{tr("Default")}</th>
                </tr>
              </thead>
              <tbody>
                {PARAMS.map(([key, values, fallback]) => (
                  <tr key={key}>
                    <td className="font-mono text-fg">{key}</td>
                    <td>{values}</td>
                    <td className="whitespace-nowrap">{fallback}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Block>
        <Block title={tr("Data")}>
          <p>{rich("Raw results: one JSON file per model in <a>visualizer/public/data/results</a>. Suites and references: <a2>bench/tests</a2>. The pull requests describe each run in detail.", { a: (c) => <a className="link" href="https://github.com/TypeWhisper/typewhisper-benchmark/tree/main/visualizer/public/data/results">{c}</a>, a2: (c) => <a className="link" href="https://github.com/TypeWhisper/typewhisper-benchmark/tree/main/bench/tests">{c}</a> })}</p>
        </Block>
      </div>
    </>
  );
}
