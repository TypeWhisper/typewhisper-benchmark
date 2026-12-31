import { Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { DEVICE_PLATFORMS } from "../data/devices";
import type { Summary } from "../data/types";
import { OriginBadge } from "../components/model-bits";
import { PageHead } from "../components/ui";

const REPO = "https://github.com/TypeWhisper/typewhisper-benchmark";
/** GitHub makes the fork and the pull request itself from here, without git. */
const UPLOAD = `${REPO}/upload/main/bench/community/results`;

const GET = `git clone --depth 1 --filter=blob:none --sparse ${REPO}
cd typewhisper-benchmark
git sparse-checkout set bench/community bench/audio/samples-librispeech-en
cd bench/community
npm ci --ignore-scripts`;

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-hairline py-8 md:grid-cols-[14rem_minmax(0,1fr)]">
      <h2 className="text-[1.0625rem] font-semibold">{title}</h2>
      <div className="flex min-w-0 max-w-[46rem] flex-col gap-3 text-[0.9375rem] leading-relaxed text-muted [&_strong]:font-medium [&_strong]:text-fg">
        {children}
      </div>
    </section>
  );
}

function Command({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(children);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-xl border border-hairline-strong bg-surface py-3.5 pr-12 pl-4 font-mono text-[0.8125rem] leading-relaxed text-fg">
        {children}
      </pre>
      <button type="button" className="btn btn-icon absolute top-1.5 right-1.5 bg-surface" aria-label={copied ? "Copied" : "Copy commands"} onClick={copy}>
        {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

export function SubmitView({ summary }: { summary: Summary }) {
  const waiting = summary.waiting ?? [];
  return (
    <>
      <PageHead
        label="Community results"
        title="Add your computer."
        lede="Measure how fast local speech models run on your Windows or Linux computer and send the result to GitHub. It takes about 20 minutes, most of it waiting."
      />
      <div className="wrap">
        <Step title="1. Get the benchmark">
          <p>
            You need{" "}
            <a className="link" href="https://git-scm.com/downloads">Git</a> and{" "}
            <a className="link" href="https://nodejs.org">Node.js</a> 22 or later. This fetches about 30 MB, not the whole repository.
          </p>
          <Command>{GET}</Command>
        </Step>
        <Step title="2. Measure">
          <p>
            Plug the computer in, close other programs and leave it alone while it runs. The first run downloads three
            models, about 1 GB, from Hugging Face.
          </p>
          <Command>npm run measure</Command>
        </Step>
        <Step title="3. Read the file">
          <p>
            The command writes one file to <code className="font-mono text-fg">bench/community/results/</code> and sends
            nothing. Everything in it becomes public once you submit it.
          </p>
          <p>
            <strong>In the file:</strong> processor, cores, memory size, system version, laptop or desktop, power mode, the
            date, times, memory use, temperature on Linux and the texts of our public test recordings.
          </p>
          <p>
            <strong>Not in it:</strong> your name, the computer&apos;s name, serial numbers, file paths or recordings of your own.
          </p>
        </Step>
        <Step title="4. Submit it">
          <p>
            Drop the file on GitHub&apos;s upload page. GitHub turns it into a pull request under your account name. A check
            looks at the model files, the texts and the times, then one of us takes it in. You publish the measurements
            under <a className="link" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
          </p>
          <p>
            <a className="btn btn-primary" href={UPLOAD}>
              Upload the file on GitHub
            </a>
          </p>
        </Step>
        <Step title="What happens next">
          <p>
            From three submissions on, your processor appears under “Measured on” with the mark{" "}
            <OriginBadge submissions={3} /> and the middle value of each number. Devices without that mark are{" "}
            <OriginBadge />.
          </p>
          <p>You send speed, wait, memory and heat. The error rates stay the ones we measured.</p>
          {waiting.length > 0 && (
            <>
              <p>
                <strong>These processors need more submissions:</strong>
              </p>
              <ul className="border-t border-hairline">
                {waiting.map((device) => (
                  <li key={`${device.platform} ${device.name} ${device.soc}`} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-hairline py-2">
                    <span>
                      <span className="text-fg">{device.name}</span> · {device.soc} · {DEVICE_PLATFORMS[device.platform]}
                    </span>
                    <span className="tabular-nums">{device.submissions} of 3</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Step>
      </div>
    </>
  );
}
