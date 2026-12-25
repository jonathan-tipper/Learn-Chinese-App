/** Mono 16-bit WAV, the one format every browser can produce the same way. */
export const SPEECH_RATE = 16_000;
export const MAX_SPEECH_SECONDS = 30;
const HEADER = 44;

export function encodeWav(samples: Float32Array, rate = SPEECH_RATE): ArrayBuffer {
  const buffer = new ArrayBuffer(HEADER + samples.length * 2);
  const view = new DataView(buffer);
  const text = (at: number, value: string) => Array.from(value).forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => view.setInt16(HEADER + i * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true));
  return buffer;
}

/** Seconds of audio in a file made by `encodeWav`, or null for anything else. */
export function wavSeconds(buffer: ArrayBuffer): number | null {
  if (buffer.byteLength <= HEADER) return null;
  const view = new DataView(buffer);
  const text = (at: number, length: number) => String.fromCharCode(...new Uint8Array(buffer, at, length));
  const valid = text(0, 4) === "RIFF" && text(8, 8) === "WAVEfmt " && text(36, 4) === "data"
    && view.getUint16(20, true) === 1 && view.getUint16(22, true) === 1
    && view.getUint32(24, true) === SPEECH_RATE && view.getUint16(34, true) === 16
    && view.getUint32(40, true) === buffer.byteLength - HEADER;
  return valid ? (buffer.byteLength - HEADER) / 2 / SPEECH_RATE : null;
}
