import { describe, expect, it } from "vitest";
import { wordsToTurns } from "./common.js";

describe("wordsToTurns", () => {
  it("joins one speaker's words across short pauses and splits at longer ones", () => {
    const turns = wordsToTurns([
      { start: 0, end: 0.4, speaker: "A" },
      { start: 0.5, end: 1.0, speaker: "A" },
      { start: 1.5, end: 2.0, speaker: "A" },
      { start: 2.6, end: 3.0, speaker: "A" },
    ]);
    expect(turns).toEqual([
      [0, 2, "A"],
      [2.6, 3, "A"],
    ]);
  });

  it("starts a new turn when the speaker changes, however short the pause", () => {
    expect(
      wordsToTurns([
        { start: 0, end: 1, speaker: "A" },
        { start: 1, end: 2, speaker: "B" },
        { start: 2.1, end: 3, speaker: "A" },
      ])
    ).toEqual([
      [0, 1, "A"],
      [1, 2, "B"],
      [2.1, 3, "A"],
    ]);
  });

  it("sorts words, drops empty or unlabelled ones and rounds to milliseconds", () => {
    expect(
      wordsToTurns([
        { start: 2, end: 2.33333, speaker: "B" },
        { start: 0, end: 1, speaker: "A" },
        { start: 1.2, end: 1.2, speaker: "A" },
        { start: 1.4, end: 1.6, speaker: "" },
      ])
    ).toEqual([
      [0, 1, "A"],
      [2, 2.333, "B"],
    ]);
  });

  it("takes the gap as an option", () => {
    const words = [
      { start: 0, end: 1, speaker: "A" },
      { start: 1.3, end: 2, speaker: "A" },
    ];
    expect(wordsToTurns(words, 0.2)).toHaveLength(2);
    expect(wordsToTurns(words, 0.5)).toHaveLength(1);
  });
});
