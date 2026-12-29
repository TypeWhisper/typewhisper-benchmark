import { describe, expect, it } from "vitest";
import { PHONE_LANGUAGES, PHONE_MODELS } from "./models.js";

describe("PHONE_MODELS", () => {
  it("names only languages of the phone runs", () => {
    for (const model of Object.values(PHONE_MODELS)) for (const language of model.languages) expect(PHONE_LANGUAGES).toContain(language);
  });

  it("has the pack of every TinyASR language among the files", () => {
    const { languages, languageArgs, files } = PHONE_MODELS.tinyasr;
    const names = files.map((file) => file.name);
    for (const language of languages) expect(names).toContain(`${languageArgs![language][0].replace("pack=", "")}.tzf`);
  });
});
