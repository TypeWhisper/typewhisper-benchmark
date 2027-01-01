import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { deUi } from "../i18n/de";
import { formatMetric, formatUsd, listJoin, plural } from "./format";
import { setLocale, tr } from "./i18n";

/** Every English text the code hands to tr(), rich() and plural(), and the calls whose text is no literal. */
function textsInCode() {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const texts = new Set<string>();
  const dynamic: string[] = [];
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(file) || /\.test\.ts$|^i18n\/|^lib\/(i18n|format)\.tsx?$/.test(file)) continue;
    const source = ts.createSourceFile(file, readFileSync(root + file, "utf8"), ts.ScriptTarget.Latest, true);
    const add = (node: ts.Expression | undefined) => {
      if (node && ts.isStringLiteralLike(node)) texts.add(node.text);
      else if (node && ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach(add);
      else dynamic.push(`${file}: ${node?.getText()}`);
    };
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const name = node.expression.getText();
        if (name === "tr" || name === "rich") add(node.arguments[0]);
        if (name === "plural") {
          add(node.arguments[1]);
          if (node.arguments[2]) add(node.arguments[2]);
          else if (ts.isStringLiteralLike(node.arguments[1])) texts.add(`${node.arguments[1].text}s`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  for (const text of ["free", "pts", "and"]) texts.add(text); // format.ts
  return { texts, dynamic };
}

const slots = (text: string) => [...text.matchAll(/\{\w+\}|<\/?\w+>/g)].map((match) => match[0]).sort();

describe("German interface", () => {
  const { texts, dynamic } = textsInCode();

  it("has every text of the code and nothing else", () => {
    expect(dynamic).toEqual([]);
    expect([...texts].filter((text) => !(text in deUi))).toEqual([]);
    expect(Object.keys(deUi).filter((text) => !texts.has(text))).toEqual([]);
  });

  it("keeps placeholders and tags", () => {
    expect(Object.entries(deUi).filter(([en, de]) => slots(en).join() !== slots(de).join())).toEqual([]);
  });
});

describe("numbers", () => {
  afterEach(() => setLocale("en"));

  it("stay as they were in English", () => {
    expect([formatMetric("wer", 0.0432), formatMetric("ms", 1234), formatMetric("price", 0.1728), formatUsd(0.21)]).toEqual(["4.3%", "1,234", "$0.173", "$0.21"]);
    expect([plural(1, "clip"), plural(1200, "clip"), listJoin(["a", "b", "c"])]).toEqual(["1 clip", "1,200 clips", "a, b and c"]);
  });

  it("follow German notation", async () => {
    await setLocale("de");
    expect([formatMetric("wer", 0.0432), formatMetric("ms", 1234), formatMetric("price", 0.1728), formatUsd(0.21)]).toEqual(["4,3\u00a0%", "1.234", "0,173\u00a0$", "0,21\u00a0$"]);
    expect([plural(1, "person", "people"), plural(1200, "person", "people"), listJoin(["a", "b", "c"])]).toEqual(["1 Person", "1.200 Personen", "a, b und c"]);
    expect(tr("Show all {count}", { count: 12 })).toBe("Alle 12 anzeigen");
  });
});
