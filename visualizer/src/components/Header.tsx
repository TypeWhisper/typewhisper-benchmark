import clsx from "clsx";
import { Check, ChevronRight, Github, Link2, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "../lib/app-state";
import { useAppState } from "../lib/app-state-context";
import { withView, type View } from "../lib/url-state";
import { embed } from "../lib/embed";
import { BarMark } from "./ui";
import { rich, tr } from "../lib/i18n";

const NAV: Array<{ view: View; label: string; also?: View[] }> = [
  { view: "leaderboard", label: tr("Leaderboard") },
  { view: "compare", label: tr("Compare") },
  { view: "models", label: tr("Models"), also: ["model"] },
  { view: "suites", label: tr("Suites"), also: ["suite"] },
  { view: "diarization", label: tr("Diarization") },
  { view: "about", label: tr("Method") },
];

/** Width in px of the fade at the end of the row of views. */
const FADE = 32;

const REPO = "https://github.com/TypeWhisper/typewhisper-benchmark";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and non-secure contexts: fall back to a hidden textarea.
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

export function ShareButton({ label = tr("Copy link"), className, iconOnlyOnPhones }: { label?: string; className?: string; iconOnlyOnPhones?: boolean }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onClick = async () => {
    const ok = await copyText(window.location.href);
    setCopied(ok ? "done" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied("idle"), 2200);
  };
  return (
    <button type="button" className={clsx("btn", className)} onClick={onClick} title={tr("Copy a link to exactly this view")}>
      {copied === "done" ? <Check className="size-4 text-accent" aria-hidden="true" /> : <Link2 className="size-4" aria-hidden="true" />}
      <span className={iconOnlyOnPhones ? "sr-only sm:not-sr-only" : undefined}>
        {copied === "done" ? tr("Link copied") : copied === "failed" ? tr("Copy failed") : label}
      </span>
      <span className="visually-hidden" aria-live="polite">
        {copied === "done" ? tr("Link copied to the clipboard") : ""}
      </span>
    </button>
  );
}

type Theme = "light" | "dark";

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  useEffect(() => {
    // Follow the system until the visitor picks a theme here.
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (localStorage.getItem("tw-bench-theme")) return;
      const next: Theme = media.matches ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      setTheme(next);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? tr("Switch to dark theme") : tr("Switch to light theme");
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      aria-label={label}
      title={label}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem("tw-bench-theme", next);
        } catch {
          // Private mode: the choice lasts for this page only.
        }
        setTheme(next);
      }}
    >
      {theme === "dark" ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
    </button>
  );
}

function GithubLink({ className }: { className?: string }) {
  return (
    <a className={clsx("btn btn-ghost btn-icon", className)} href={REPO} aria-label={tr("Source and raw results on GitHub")} title={tr("Source and raw results on GitHub")}>
      <Github className="size-4" aria-hidden="true" />
    </a>
  );
}

function ViewLink({ item, className }: { item: (typeof NAV)[number]; className?: string }) {
  const { state } = useAppState();
  const current = state.view === item.view || item.also?.includes(state.view);
  return (
    <Link
      to={(s) => withView(s, item.view)}
      aria-current={current ? "page" : undefined}
      className={clsx(
        "rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
        current ? "bg-surface text-fg" : "text-muted hover:text-fg",
        className
      )}
    >
      {item.label}
    </Link>
  );
}

/** The views in one row. Where they do not fit they scroll sideways: a fade and an arrow show that more follow. */
function EmbedNav() {
  const { state } = useAppState();
  const nav = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ before: false, after: false });

  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const update = () => {
      const before = el.scrollLeft > 4;
      const after = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setMore((m) => (m.before === before && m.after === after ? m : { before, after }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  const overflows = more.before || more.after;
  // Bring the current view into the row without moving the page. Again once the arrow has taken its space.
  useEffect(() => {
    const el = nav.current;
    const link = el?.querySelector<HTMLElement>("[aria-current=page]");
    if (!el || !link) return;
    const row = el.getBoundingClientRect();
    const box = link.getBoundingClientRect();
    if (box.left < row.left + FADE) el.scrollLeft += box.left - row.left - FADE;
    else if (box.right > row.right - FADE) el.scrollLeft += box.right - row.right + FADE;
  }, [state.view, overflows]);

  const mask = `linear-gradient(to right, ${more.before ? "transparent" : "#000"}, #000 ${FADE}px, #000 calc(100% - ${FADE}px), ${more.after ? "transparent" : "#000"})`;
  return (
    <div className="-ml-3 flex min-w-0 flex-1 items-center">
      <nav
        ref={nav}
        aria-label={tr("Views")}
        className="min-w-0 overflow-x-auto [scrollbar-width:none]"
        style={overflows ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      >
        <ul className="flex items-center sm:gap-1">
          {NAV.map((item) => (
            <li key={item.view} className="flex-none">
              <ViewLink item={item} className="block max-sm:px-2.5" />
            </li>
          ))}
        </ul>
      </nav>
      {/* For pointers only: the keyboard and screen readers reach every link in the row without it. */}
      {overflows && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className={clsx("flex h-9 w-6 flex-none items-center justify-center text-muted hover:text-fg", !more.after && "invisible")}
          onClick={() => nav.current?.scrollBy({ left: nav.current.clientWidth * 0.6, behavior: "smooth" })}
        >
          <ChevronRight className="size-4" />
        </button>
      )}
    </div>
  );
}

const BAR = "sticky border-b border-hairline bg-bg/85 backdrop-blur-md backdrop-saturate-150";

export function Header() {
  // typewhisper.com has the logo and the theme switch in the header above, so only the views remain.
  if (embed()) {
    return (
      <div className={clsx(BAR, "top-[var(--site-header-height)] z-30")}>
        <div className="wrap flex h-[var(--header-height)] items-center gap-2">
          <EmbedNav />
          <ShareButton iconOnlyOnPhones className="max-sm:w-9 max-sm:border-transparent max-sm:px-0" />
          <GithubLink className="max-sm:hidden" />
        </div>
      </div>
    );
  }
  return (
    <header className={clsx(BAR, "top-0 z-40")}>
      <div className="wrap flex h-[var(--header-height)] items-center gap-4">
        <Link
          to={(s) => withView(s, "leaderboard")}
          className="flex flex-none items-center gap-2 rounded-md text-[0.9375rem] font-semibold tracking-[-0.01em]"
        >
          <BarMark className="size-4" />
          <span>{rich("TypeWhisper <span>STT Benchmark</span>", { span: (c) => <span className="font-normal text-muted">{c}</span> })}
          </span>
        </Link>
        <nav aria-label={tr("Views")} className="ml-4 hidden md:block">
          <ul className="flex items-center gap-1">
            {NAV.map((item) => (
              <li key={item.view}>
                <ViewLink item={item} />
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <ShareButton iconOnlyOnPhones className="max-sm:w-9 max-sm:border-transparent max-sm:px-0" />
          <ThemeToggle />
          <GithubLink />
        </div>
      </div>
      {/* Phones: the views scroll sideways under the bar. */}
      <nav aria-label={tr("Views")} className="border-t border-hairline md:hidden">
        <ul className="wrap flex items-center gap-1 overflow-x-auto py-1.5">
          {NAV.map((item) => (
            <li key={item.view} className="flex-none">
              <ViewLink item={item} className="block" />
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
