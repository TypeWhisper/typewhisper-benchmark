import { describe, expect, it } from "vitest";
import { decodeMsgPack, encodeMsgPack } from "./msgpack.js";

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("MessagePack", () => {
  it("encodes the spec's small forms", () => {
    expect(hex(encodeMsgPack(null))).toBe("c0");
    expect(hex(encodeMsgPack(true))).toBe("c3");
    expect(hex(encodeMsgPack(5))).toBe("05");
    expect(hex(encodeMsgPack(-3))).toBe("fd");
    expect(hex(encodeMsgPack(200))).toBe("ccc8");
    expect(hex(encodeMsgPack(16_000))).toBe("cd3e80");
    expect(hex(encodeMsgPack(-200))).toBe("d1ff38");
    expect(hex(encodeMsgPack(0.5))).toBe("cb3fe0000000000000");
    expect(hex(encodeMsgPack("audio"))).toBe("a5617564696f");
    expect(hex(encodeMsgPack(new Uint8Array([1, 0])))).toBe("c4020100");
    expect(hex(encodeMsgPack({ type: "audio_done" }))).toBe("81a474797065aa617564696f5f646f6e65");
  });

  it("round-trips a config message and audio", () => {
    const pcm = new Uint8Array(3_200).map((_, i) => i % 256);
    const message = {
      type: "config",
      audio: { format: "pcm_s16le", sample_rate: 16_000, channels: 1 },
      turn_detection: { mode: "manual" },
      results: { drafts: true, diarize: false },
      language_hints: ["de"],
      data: pcm,
      long: "x".repeat(300),
      big: 70_000,
      bigger: 2 ** 40,
      negative: -70_000,
    };
    const decoded = decodeMsgPack(encodeMsgPack(message)) as Record<string, unknown>;
    expect(decoded).toEqual(message);
  });

  it("decodes the server's float32 and wide forms and refuses broken data", () => {
    expect(decodeMsgPack(Uint8Array.from(Buffer.from("ca3f800000", "hex")))).toBe(1);
    expect(decodeMsgPack(Uint8Array.from(Buffer.from("d0ff", "hex")))).toBe(-1);
    expect(decodeMsgPack(Uint8Array.from(Buffer.from("dc000201c2", "hex")))).toEqual([1, false]);
    expect(decodeMsgPack(Uint8Array.from(Buffer.from("de0001a161c0", "hex")))).toEqual({ a: null });
    expect(() => decodeMsgPack(Uint8Array.from(Buffer.from("a5617564", "hex")))).toThrow(/end of data/);
    expect(() => decodeMsgPack(Uint8Array.from(Buffer.from("c0c0", "hex")))).toThrow(/trailing/);
    expect(() => decodeMsgPack(Uint8Array.from(Buffer.from("d40100", "hex")))).toThrow(/unsupported/);
  });
});
