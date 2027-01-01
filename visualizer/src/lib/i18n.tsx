/**
 * Texts of the interface in the visitor's language. The English text in the code is the key, so the
 * English site needs no table and a text without a translation shows in English. The German texts
 * are in src/i18n; i18n.test.ts fails when one is missing.
 *
 * The language is set once, before the first render (main.tsx, embed.tsx).
 */
import { Fragment, type ReactNode } from "react";

export type Locale = "en" | "de";
export type Messages = Record<string, string>;

let current: Locale = "en";
let messages: Messages = {};

export async function setLocale(locale: Locale): Promise<void> {
  messages = locale === "de" ? (await import("../i18n/de")).de : {};
  current = locale;
}

/** For Intl: number, date and language names. */
export const intlLocale = (): string => (current === "de" ? "de-DE" : "en-US");
export const isGerman = (): boolean => current === "de";

/** Text that comes with the data, such as suite descriptions and model notes. */
export function trData(text: string): string {
  return Object.hasOwn(messages, text) ? messages[text] : text;
}

/** `tr("Show all {count}", { count: 12 })` */
export function tr(text: string, values: Record<string, string | number> = {}): string {
  return trData(text).replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

type Part = ReactNode | ((children: ReactNode) => ReactNode);

/**
 * The same with elements in the sentence: `rich("Open the <link>results</link> of {name}", { link: (c) => <a>{c}</a>, name })`.
 */
export function rich(text: string, parts: Record<string, Part>): ReactNode {
  const render = (source: string): ReactNode[] => {
    const nodes: ReactNode[] = [];
    let rest = source;
    for (let match = /\{(\w+)\}|<(\w+)>(.*?)<\/\2>/s.exec(rest); match; match = /\{(\w+)\}|<(\w+)>(.*?)<\/\2>/s.exec(rest)) {
      if (match.index) nodes.push(rest.slice(0, match.index));
      const part = parts[match[1] ?? match[2]];
      nodes.push(
        <Fragment key={nodes.length}>{typeof part === "function" ? part(match[3] == null ? null : render(match[3])) : part}</Fragment>
      );
      rest = rest.slice(match.index + match[0].length);
    }
    if (rest) nodes.push(rest);
    return nodes;
  };
  return render(trData(text));
}
