import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/voice/tts/route";
import { env } from "@/lib/env";
import { SPEECH_MODEL } from "@/lib/models";
import { speechCostUsd } from "@/server/llm/speech";
import * as store from "@/server/store";

const connection = vi.hoisted(() => ({
  open: vi.fn(), send: vi.fn(), close: vi.fn(),
  terminal: "completed",
  transcript: "你好。",
  silent: false
}));

vi.mock("openai/realtime/ws", async () => {
  const { EventEmitter } = await import("node:events");
  class MockRealtime extends EventEmitter {
    socket = new EventEmitter();
    close = connection.close;
    constructor(...args: unknown[]) {
      super();
      connection.open(...args);
      queueMicrotask(() => this.emit("session.created", {}));
    }

    send(event: { type: string }) {
      connection.send(event);
      if (event.type === "session.update") {
        this.emit("session.updated", {});
      } else if (!connection.silent) {
        if (connection.terminal === "error") {
          this.emit("error", new Error("private provider diagnostic"));
          return;
        }
        this.emit("response.output_audio.delta", { delta: "AAA=" });
        this.emit("response.output_audio.delta", { delta: "AAA=" });
        this.emit("response.output_audio_transcript.done", { transcript: connection.transcript });
        this.emit("response.done", { response: {
          status: connection.terminal,
          usage: { input_tokens: 10, output_tokens: 12, output_token_details: { audio_tokens: 10 }, total_tokens: 22 }
        } });
      }
    }
  }
  return { OpenAIRealtimeWS: MockRealtime };
});

function request(body: Record<string, unknown>, signal?: AbortSignal) {
  return new Request("http://localhost/api/voice/tts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal
  });
}

const originalEnv = { ...env };

describe("OpenAI speech", () => {
  beforeEach(() => {
    vi.stubEnv("ALLOW_DEV_AUTH_FALLBACK", "true");
    Object.assign(env, { openaiApiKey: "synthetic-key", openaiTtsVoice: "marin" });
    Object.assign(connection, { terminal: "completed", transcript: "你好。", silent: false });
    vi.spyOn(store, "logAgentRun").mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("requests verbatim Mandarin and wraps every chunk in a playable mono WAV", async () => {
    const response = await POST(request({ text: "你好", lang: "zh", speed: 0.85 }));
    expect(response.status).toBe(200);
    expect(connection.open).toHaveBeenCalledWith(expect.objectContaining({ model: SPEECH_MODEL }), expect.objectContaining({ apiKey: "synthetic-key" }));
    expect(connection.send.mock.calls[0][0]).toMatchObject({
      type: "session.update", session: { audio: { output: {
        voice: "marin", speed: 0.85, format: { type: "audio/pcm", rate: 24000 }
      } } }
    });
    expect(connection.send.mock.calls[1][0]).toMatchObject({
      type: "response.create", response: {
        conversation: "none", output_modalities: ["audio"],
        instructions: expect.stringContaining("Mandarin"),
        input: [{ role: "user", content: [{ type: "input_text", text: "你好" }] }]
      }
    });
    const data = await response.json();
    expect(data).toMatchObject({ provider: "openai", voiceId: "marin", format: "audio/wav;base64" });
    const wav = Buffer.from(data.audioBase64, "base64");
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt32LE(40)).toBe(4);
    expect(wav.length).toBe(48);
    expect(connection.close).toHaveBeenCalledOnce();
    expect(store.logAgentRun).toHaveBeenCalledWith(expect.objectContaining({
      provider: `openai:${SPEECH_MODEL}`, tokens: 22, costEstimate: 0.000211
    }));
  });

  it("preserves English playback and an explicit supported voice", async () => {
    connection.transcript = "Thank you!";
    const response = await POST(request({ text: "Thank you", voiceId: "cedar", lang: "en" }));
    expect((await response.json()).voiceId).toBe("cedar");
    expect(connection.send.mock.calls[1][0].response.instructions).toContain("English");
  });

  it("never opens a socket with a missing key or an invalid input", async () => {
    expect((await POST(request({ text: "Hi", voiceId: "invalid" }))).status).toBe(400);
    expect((await POST(request({ text: "a".repeat(1201) }))).status).toBe(400);
    Object.assign(env, { openaiApiKey: "" });
    expect((await POST(request({ text: "Hi" }))).status).toBe(503);
    expect(connection.open).not.toHaveBeenCalled();
  });

  it("does not expose connection setup errors", async () => {
    connection.open.mockImplementationOnce(() => { throw new Error("private provider diagnostic"); });
    const response = await POST(request({ text: "你好" }));
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("private provider diagnostic");
  });

  it.each(["incomplete", "failed", "error", "cancelled"])("rejects %s audio and closes the socket", async terminal => {
    connection.terminal = terminal;
    const response = await POST(request({ text: "你好" }));
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("private provider diagnostic");
    expect(connection.close).toHaveBeenCalledOnce();
  });

  it("discards speech containing additional commentary", async () => {
    connection.transcript = "The correct answer is 你好";
    expect((await POST(request({ text: "你好" }))).status).toBe(502);
  });

  it("ends a pending socket if the learner disconnects", async () => {
    connection.silent = true;
    const abort = new AbortController();
    const result = POST(request({ text: "你好" }, abort.signal));
    await vi.waitFor(() => expect(connection.send).toHaveBeenCalledTimes(2));
    abort.abort();
    expect((await result).status).toBe(408);
    expect(connection.close).toHaveBeenCalledOnce();
  });

  it("estimates text and audio charges separately", () => {
    expect(speechCostUsd({ input_tokens: 100, output_tokens: 500, output_token_details: { audio_tokens: 400 } })).toBe(0.0083);
  });
});
