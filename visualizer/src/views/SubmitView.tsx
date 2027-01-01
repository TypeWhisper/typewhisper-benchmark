import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { DEVICE_PLATFORMS } from "../data/devices";
import type { Summary } from "../data/types";
import { OriginBadge } from "../components/model-bits";
import { PageHead } from "../components/ui";
import { rich, tr } from "../lib/i18n";

const REPO = "https://github.com/TypeWhisper/typewhisper-benchmark";

const GET = `git clone --depth 1 --filter=blob:none --sparse ${REPO}
cd typewhisper-benchmark
git sparse-checkout set bench/community bench/audio/samples-librispeech-en
cd bench/community
npm ci --ignore-scripts`;

function Command({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(children);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    // The button has a column of its own, so long lines scroll beside it and not below it.
    <div className="flex items-start rounded-xl border border-hairline-strong bg-surface">
      <pre className="min-w-0 flex-1 overflow-x-auto py-3.5 pl-4 font-mono text-[0.8125rem] leading-relaxed text-fg">
        {children}
      </pre>
      <button type="button" className="btn btn-icon m-1.5 shrink-0" aria-label={copied ? tr("Copied") : tr("Copy commands")} onClick={copy}>
        {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

const SAMPLE = `{
 "runtime": "sherpa-onnx 1.13.8",
 "measuredAt": "2027-01-15",
 "device": {
  "platform": "windows",
  "chip": "AMD Ryzen 7 7800X3D",
  "cores": 8,
  "threads": 16,
  "memoryGb": 32,
  "system": "Windows 11 26H2",
  "laptop": false
 },
 "conditions": { "power": "mains", … },
 "models": [
  {
   "id": "parakeet-v3",
   "rounds": [
    { "loadMs": 1612,
      "clipMs": [354.1, 662.7, …],
      "memoryMb": { "peak": 1130, … } }, …
   ],
   "texts": ["He hoped there would be …", …]
  }, …
 ]
}`;

export function SubmitView({ summary }: { summary: Summary }) {
  const waiting = summary.waiting ?? [];
  const item = "relative border-l border-hairline pb-8 pl-7 last:border-transparent last:pb-0";
  const dot = "absolute top-0 -left-3.5 grid size-7 place-items-center rounded-full border border-hairline-strong bg-raised text-sm font-semibold tabular-nums";
  return (
    <>
      <PageHead
        label={tr("Community results")}
        title={tr("How fast is your computer?")}
        lede={tr("Measure local speech models on your Windows or Linux computer. You get your own numbers, and you can add them to this benchmark.")}
      />
      <div className="wrap grid gap-12 border-t border-hairline pt-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <ol className="ml-3.5 min-w-0 text-[0.9375rem] leading-relaxed text-muted">
          <li className={item}>
            <span className={dot}>1</span>
            <h2 className="mb-2 text-[1.0625rem] font-semibold text-fg">{tr("Get it")}</h2>
            <p className="mb-3">{rich("Needs <a>Git</a> and <a2>Node.js</a2> 22 or later. Fetches about 30 MB.", { a: (c) => <a className="link" href="https://git-scm.com/downloads">{c}</a>, a2: (c) => <a className="link" href="https://nodejs.org/en/download">{c}</a> })}</p>
            <Command>{GET}</Command>
            <p className="mt-3">{rich("If PowerShell says that running scripts is disabled, write <code>npm.cmd</code> instead of <code2>npm</code2> or use the Command Prompt.", { code: (c) => <code className="font-mono text-[0.8125rem] text-fg">{c}</code>, code2: (c) => <code className="font-mono text-[0.8125rem] text-fg">{c}</code> })}</p>
          </li>
          <li className={item}>
            <span className={dot}>2</span>
            <h2 className="mb-2 text-[1.0625rem] font-semibold text-fg">{tr("Measure, 10 to 20 minutes")}</h2>
            <p className="mb-3">{tr("Plug the computer in, close other programs, above all browsers, and leave it alone. Downloads about 1 GB of models first.")}</p>
            <Command>npm run measure</Command>
          </li>
          <li className={item}>
            <span className={dot}>3</span>
            <h2 className="mb-2 text-[1.0625rem] font-semibold text-fg">{tr("Send the file, if you like")}</h2>
            <p className="mb-3">{rich("The command writes one file to <code>bench/community/results/</code> and sends nothing. To submit it, open the GitHub link the command ends with, paste the content of the file and choose <strong>Propose changes</strong>.", { code: (c) => <code className="font-mono text-[0.8125rem] text-fg">{c}</code>, strong: (c) => <strong className="font-medium text-fg">{c}</strong> })}</p>
            <p>{rich("GitHub makes a pull request of it under your account name and a check compares it with our runs. You publish the measurements under <a>CC BY 4.0</a>.", { a: (c) => <a className="link" href="https://creativecommons.org/licenses/by/4.0/">{c}</a> })}</p>
            <p className="mt-3">{rich("On your first pull request here, the check waits until one of us starts it. If something does not work, <a>open an issue on GitHub</a>.", { a: (c) => <a className="link" href={`${REPO}/issues/new`}>{c}</a> })}</p>
          </li>
        </ol>
        <aside className="min-w-0">
          <h2 className="mb-1 text-[1.0625rem] font-semibold">{tr("This is all you send")}</h2>
          <p className="mb-3 text-sm text-muted">{tr("No name, computer name, serial number, path or recording of yours.")}</p>
          <pre className="overflow-x-auto rounded-xl border border-hairline-strong bg-surface px-4 py-3.5 font-mono text-xs leading-relaxed text-fg">{SAMPLE}</pre>
        </aside>
      </div>
      <div className="wrap mt-12">
        <section className="border-t border-hairline pt-8">
          <h2 className="text-[1.0625rem] font-semibold">{tr("Three submissions put a processor on the leaderboard")}</h2>
          <p className="mt-2 max-w-3xl text-[0.9375rem] text-muted">{rich("It shows the middle value of each number and says who measured: {community} or {typewhisper}. The error rates stay the ones we measured.", { community: <OriginBadge submissions={3} />, typewhisper: <OriginBadge /> })}</p>
          {waiting.length > 0 && <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {waiting.map((device) => (
              <li key={device.name} className="rounded-xl border border-hairline p-4">
                <p className="font-medium">{device.name}</p>
                <p className="text-sm text-muted">{device.soc} · {DEVICE_PLATFORMS[device.platform]}</p>
                <p className="mt-3 flex items-center gap-1.5 text-sm text-muted">
                  {[1, 2, 3].map((n) => <span key={n} className={n <= (device.submissions ?? 0) ? "h-1.5 w-8 rounded-full bg-primary" : "h-1.5 w-8 rounded-full bg-fg/10"} />)}
                  <span className="ml-1.5">{tr("{submissions} of 3", { submissions: device.submissions ?? 0 })}</span>
                </p>
              </li>
            ))}
          </ul>}
        </section>
      </div>
    </>
  );
}
