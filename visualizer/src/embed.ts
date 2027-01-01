/**
 * The entry for typewhisper.com, which shows this app on /en/benchmark/ and /de/benchmark/:
 *
 *   const { mount } = await import("https://typewhisper.github.io/typewhisper-benchmark/embed/benchmark.js");
 *   await mount(element, { locale: "de" });
 *
 * The code and the data stay here, so new results and features reach the website with the deploy of this repo.
 */
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { loadSummary } from "./data/load";
import { setEmbed } from "./lib/embed";
import { setLocale, type Locale } from "./lib/i18n";
import css from "./embed.css?inline";

export interface MountOptions {
  locale: Locale;
  onUrlChange?: () => void;
}

/** Renders the app into `element` once its data is there. Rejects when something did not load. */
export async function mount(element: HTMLElement, { locale, onUrlChange }: MountOptions): Promise<void> {
  setEmbed({ onUrlChange, title: document.title });
  // The app reads its texts while its modules load, so the language comes first.
  await setLocale(locale);
  const [{ default: App }] = await Promise.all([import("./App"), loadSummary()]);

  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);

  element.classList.add("tw-bench");
  const root = document.documentElement;
  const syncTheme = () => {
    element.dataset.theme = root.classList.contains("dark") ? "dark" : "light";
  };
  syncTheme();
  new MutationObserver(syncTheme).observe(root, { attributeFilter: ["class"] });
  // In one step, so the page can take its placeholder away right after.
  flushSync(() => createRoot(element).render(createElement(App)));
}
