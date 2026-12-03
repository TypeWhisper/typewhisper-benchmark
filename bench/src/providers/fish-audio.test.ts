import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billedSeconds, createBatchForm, FISH_AUDIO_MODELS, FishAudioProvider, realtimeConfig } from "./fish-audio.js";
import { decodeMsgPack, encodeMsgPack, type MsgPackValue } from "./msgpack.js";

vi.mock("./assemblyai.js", () => ({ decodePcm16: async () => Buffer.alloc(3_200), encodeUpload: async () => Buffer.alloc(0) }));
// The session log belongs to real runs.
vi.mock("fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("fs/promises")>()),
  appendFile: vi.fn(async () => undefined),
  mkdir: vi.fn(async () => undefined),
}));

type Message = { [key: string]: MsgPackValue };

/** A realtime endpoint whose answers each test scripts per session. */
class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static sessions: FakeSocket[] = [];
  static script: (socket: FakeSocket, message: Message) => void = () => {};

  readyState = FakeSocket.CONNECTING;
  binaryType = "";
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  readonly index = FakeSocket.sessions.length;

  constructor() {
    FakeSocket.sessions.push(this);
    setTimeout(() => {
      this.readyState = FakeSocket.OPEN;
      this.onopen?.();
    }, 0);
  }

  send(data: Uint8Array): void {
    FakeSocket.script(this, decodeMsgPack(data) as Message);
  }

  reply(message: Message | Uint8Array): void {
    const bytes = message instanceof Uint8Array ? message : encodeMsgPack(message);
    this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  }

  close(): void {
    this.readyState = FakeSocket.CLOSED;
  }
}

describe("FishAudioProvider", () => {
  it("has the batch and realtime models", () => {
    const provider = new FishAudioProvider();
    expect(provider.id).toBe("fish-audio");
    expect(provider.type).toBe("cloud");
    expect(provider.models).toEqual(["transcribe-2-pro", "transcribe-1-pro", "transcribe-1", "transcribe-stream-2", "transcribe-stream-1"]);
    // The model header must match exactly, or the API serves transcribe-1 (files) or transcribe-stream-1 (realtime).
    for (const [model, entry] of Object.entries(FISH_AUDIO_MODELS)) expect(entry.header).toBe(model);
  });

  it("takes the suite languages and auto", () => {
    const provider = new FishAudioProvider();
    for (const language of ["en", "de", "ru", "es", "fr", "it", "pt", "nl", "auto"]) {
      expect(provider.supportsLanguage("transcribe-stream-2", language)).toBe(true);
    }
    expect(provider.supportsLanguage("transcribe-2-pro", "xx")).toBe(false);
    expect(provider.supportsLanguage("unknown", "en")).toBe(false);
  });

  it("sends the Pro models plain-text options and transcribe-1 only the language", async () => {
    const pro = createBatchForm(new Uint8Array([1, 2]), FISH_AUDIO_MODELS["transcribe-2-pro"], "de");
    expect([...pro.keys()]).toEqual(["audio", "language", "diarize", "tag_audio_events"]);
    expect(pro.get("language")).toBe("de");
    expect(pro.get("diarize")).toBe("false");
    expect(pro.get("tag_audio_events")).toBe("false");
    const file = pro.get("audio") as File;
    expect(file.name).toBe("audio.m4a");
    expect(file.type).toBe("audio/mp4");

    const legacy = createBatchForm(new Uint8Array([1]), FISH_AUDIO_MODELS["transcribe-1"], "auto");
    expect([...legacy.keys()]).toEqual(["audio"]);
  });

  it("configures a push-to-talk session, with language hints only for transcribe-stream-2", () => {
    expect(realtimeConfig(FISH_AUDIO_MODELS["transcribe-stream-2"], "de")).toEqual({
      type: "config",
      audio: { format: "pcm_s16le", sample_rate: 16_000, channels: 1 },
      turn_detection: { mode: "manual" },
      results: { drafts: true, diarize: false, tag_audio_events: false },
      language_hints: ["de"],
    });
    expect(realtimeConfig(FISH_AUDIO_MODELS["transcribe-stream-2"], "auto")).not.toHaveProperty("language_hints");
    expect(realtimeConfig(FISH_AUDIO_MODELS["transcribe-stream-1"], "de")).not.toHaveProperty("language_hints");
  });

  it("bills whole seconds, rounded up", () => {
    expect(billedSeconds(0.2)).toBe(1);
    expect(billedSeconds(3)).toBe(3);
    expect(billedSeconds(3.01)).toBe(4);
  });

  it("starts no retry after dispose", async () => {
    vi.useFakeTimers();
    try {
      const provider = new FishAudioProvider();
      const streamOnce = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
      Object.assign(provider, { streamOnce });
      const audio = { filePath: "clip.wav", language: "de", durationSeconds: 1 } as Parameters<typeof provider.transcribe>[0];
      const result = provider.transcribe(audio, "transcribe-stream-2");
      const settled = expect(result).rejects.toThrow("disposed");
      await vi.advanceTimersByTimeAsync(0);
      expect(streamOnce).toHaveBeenCalledTimes(1);
      provider.dispose();
      await vi.advanceTimersByTimeAsync(10_000);
      await settled;
      expect(streamOnce).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries a busy account and stops at a refused request", async () => {
    vi.useFakeTimers();
    const original = process.env.FISH_AUDIO_API_KEY;
    process.env.FISH_AUDIO_API_KEY = "test";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"status":429,"message":"busy"}', { status: 429 }))
      .mockResolvedValueOnce(new Response('{"text":" Hallo Welt. ","language_code":"de"}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"status":402,"message":"Insufficient API credit"}', { status: 402 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const provider = new FishAudioProvider();
      const audio = { filePath: "clip.wav", language: "de", durationSeconds: 2.5 } as Parameters<typeof provider.transcribe>[0];
      const result = provider.transcribe(audio, "transcribe-2-pro");
      await vi.advanceTimersByTimeAsync(5_000);
      const ok = await result;
      expect(ok.text).toBe("Hallo Welt.");
      expect(ok.cost).toBeCloseTo((3 / 3600) * 0.06);
      expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ model: "transcribe-2-pro" });
      await expect(provider.transcribe(audio, "transcribe-1")).rejects.toThrow(/402/);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
      if (original === undefined) delete process.env.FISH_AUDIO_API_KEY;
      else process.env.FISH_AUDIO_API_KEY = original;
    }
  });

  it("aborts the batch request when the runner gives up on the clip", async () => {
    const original = process.env.FISH_AUDIO_API_KEY;
    process.env.FISH_AUDIO_API_KEY = "test";
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true }))
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const provider = new FishAudioProvider();
      const controller = new AbortController();
      const audio = { filePath: "clip.wav", language: "de", durationSeconds: 2 } as Parameters<typeof provider.transcribe>[0];
      const pending = provider.transcribe(audio, "transcribe-2-pro", controller.signal);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      controller.abort();
      await expect(pending).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      if (original === undefined) delete process.env.FISH_AUDIO_API_KEY;
      else process.env.FISH_AUDIO_API_KEY = original;
    }
  });

  describe("realtime sessions", () => {
    const audio = { filePath: "clip.wav", language: "de", durationSeconds: 0.1 } as Parameters<FishAudioProvider["transcribe"]>[0];
    let original: string | undefined;

    beforeEach(() => {
      vi.useFakeTimers();
      original = process.env.FISH_AUDIO_API_KEY;
      process.env.FISH_AUDIO_API_KEY = "test";
      FakeSocket.sessions = [];
      vi.stubGlobal("WebSocket", FakeSocket);
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
      if (original === undefined) delete process.env.FISH_AUDIO_API_KEY;
      else process.env.FISH_AUDIO_API_KEY = original;
    });

    it("retries a session that ends with a 5xx error", async () => {
      FakeSocket.script = (socket, message) => {
        if (message.type === "config") {
          socket.reply({ type: "session_started", config: { model: "transcribe-stream-2" } });
          if (socket.index === 0) socket.reply({ type: "error", error_type: "engine_error", code: 503, recoverable: false, message: "busy" });
        } else if (message.type === "audio_done") {
          socket.reply({ type: "committed", turn_index: 0, text: " Hallo Welt. ", reason: "audio_done" });
          socket.reply({ type: "session_done" });
        }
      };
      const provider = new FishAudioProvider();
      const result = provider.transcribe(audio, "transcribe-stream-2");
      await vi.advanceTimersByTimeAsync(5_000);
      expect((await result).text).toBe("Hallo Welt.");
      expect(FakeSocket.sessions).toHaveLength(2);
    });

    it("fails the clip, not the process, on an unreadable message", async () => {
      FakeSocket.script = (socket, message) => {
        // A string of five bytes that holds only three.
        if (message.type === "config") socket.reply(new Uint8Array([0xa5, 0x61, 0x75, 0x64]));
      };
      const provider = new FishAudioProvider();
      const result = provider.transcribe(audio, "transcribe-stream-2");
      const settled = expect(result).rejects.toThrow(/unreadable message/);
      await vi.advanceTimersByTimeAsync(1_000);
      await settled;
      expect(FakeSocket.sessions).toHaveLength(1);
      expect(FakeSocket.sessions[0].readyState).toBe(FakeSocket.CLOSED);
    });

    it("closes the session when the runner gives up on the clip", async () => {
      FakeSocket.script = (socket, message) => {
        if (message.type === "config") socket.reply({ type: "session_started", config: { model: "transcribe-stream-2" } });
      };
      const provider = new FishAudioProvider();
      const controller = new AbortController();
      const result = provider.transcribe(audio, "transcribe-stream-2", controller.signal);
      const settled = expect(result).rejects.toThrow(/gave up/);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(FakeSocket.sessions[0].readyState).toBe(FakeSocket.OPEN);
      controller.abort();
      await vi.advanceTimersByTimeAsync(0);
      await settled;
      expect(FakeSocket.sessions).toHaveLength(1);
      expect(FakeSocket.sessions[0].readyState).toBe(FakeSocket.CLOSED);
    });
  });
});
