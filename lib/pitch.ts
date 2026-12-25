/**
 * Pitch tracking for tone feedback. Runs on the learner's device on plain mono samples.
 * Speech recognition repairs wrong tones on its way to text, so tones are measured here instead.
 */

const FRAME_SECONDS = 0.025;
const HOP_SECONDS = 0.01;
const MIN_HZ = 65;
const MAX_HZ = 500;
/** Normalised autocorrelation above this counts as voiced. */
const VOICED = 0.45;

export interface PitchPoint {
  /** Seconds from the start of the recording. */
  time: number;
  /** Semitones above 55 Hz. */
  pitch: number;
}

const semitones = (hz: number) => 12 * Math.log2(hz / 55);

export function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Average blocks of samples down to about 8 kHz: enough for pitch, and several times faster. */
function downsample(samples: Float32Array, rate: number) {
  const factor = Math.max(1, Math.floor(rate / 8000));
  const out = new Float32Array(Math.floor(samples.length / factor));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let j = 0; j < factor; j++) sum += samples[i * factor + j];
    out[i] = sum / factor;
  }
  return { samples: out, rate: rate / factor };
}

/** Pitch of each voiced frame. Silence, breath and unvoiced consonants are left out. */
export function trackPitch(input: Float32Array, inputRate: number): PitchPoint[] {
  const { samples, rate } = downsample(input, inputRate);
  const size = Math.round(FRAME_SECONDS * rate);
  const hop = Math.round(HOP_SECONDS * rate);
  const minLag = Math.floor(rate / MAX_HZ);
  const maxLag = Math.ceil(rate / MIN_HZ);

  const loudness: number[] = [];
  for (let start = 0; start + size + maxLag < samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < size; i++) energy += samples[start + i] ** 2;
    loudness.push(Math.sqrt(energy / size));
  }
  const loudest = Math.max(0, ...loudness);
  if (loudest < 0.003) return [];

  const points: PitchPoint[] = [];
  const scores = new Float32Array(maxLag + 2);
  loudness.forEach((level, frame) => {
    if (level < loudest * 0.08) return;
    const start = frame * hop;
    let best = 0;
    for (let lag = minLag; lag <= maxLag + 1; lag++) {
      let cross = 0;
      let a = 0;
      let b = 0;
      for (let i = 0; i < size; i++) {
        const x = samples[start + i];
        const y = samples[start + i + lag] ?? 0;
        cross += x * y;
        a += x * x;
        b += y * y;
      }
      scores[lag] = cross / Math.sqrt(a * b + 1e-9);
      if (scores[lag] > best) best = scores[lag];
    }
    if (best < VOICED) return;
    // The first strong peak, not the tallest: later peaks are whole multiples of the period.
    for (let lag = minLag + 1; lag <= maxLag; lag++) {
      if (scores[lag] < best * 0.9 || scores[lag] < scores[lag - 1] || scores[lag] < scores[lag + 1]) continue;
      const curve = scores[lag - 1] - 2 * scores[lag] + scores[lag + 1];
      const shift = curve ? (scores[lag - 1] - scores[lag + 1]) / (2 * curve) : 0;
      points.push({ time: (start + size / 2) / rate, pitch: semitones(rate / (lag + shift)) });
      break;
    }
  });
  return clean(points);
}

/** Undo octave slips, smooth single-frame spikes and drop stray fragments. */
function clean(points: PitchPoint[]) {
  const centre = median(points.map((point) => point.pitch));
  const folded = points.map((point) => {
    let { pitch } = point;
    if (pitch - centre > 9 && Math.abs(pitch - 12 - centre) < 6) pitch -= 12;
    if (centre - pitch > 11 && Math.abs(pitch + 12 - centre) < 4) pitch += 12;
    return { ...point, pitch };
  });
  const smooth = folded.map((point, index) => ({
    ...point,
    pitch: median(folded.slice(Math.max(0, index - 2), index + 3).filter((near) => Math.abs(near.time - point.time) < 0.04).map((near) => near.pitch))
  }));
  return runs(smooth).filter((run) => run.length >= 4).flat();
}

/** Split where voicing stops, or where pitch jumps further than a voice can. */
export function runs(points: PitchPoint[]) {
  const out: PitchPoint[][] = [];
  for (const point of points) {
    const previous = out.at(-1)?.at(-1);
    if (previous && point.time - previous.time < 0.035 && Math.abs(point.pitch - previous.pitch) < 5) out.at(-1)!.push(point);
    else out.push([point]);
  }
  return out;
}

/** The part of the speaker's voice they use for tones, in semitones. */
export interface VoiceRange { low: number; high: number }

const MIN_RANGE = 8;

/** Needs a few different words: one word alone says little about how high a voice goes. */
export function voiceRange(pitches: number[]): VoiceRange | null {
  if (pitches.length < 60) return null;
  const sorted = [...pitches].sort((a, b) => a - b);
  const low = sorted[Math.floor(sorted.length * 0.05)];
  const high = sorted[Math.floor(sorted.length * 0.95)];
  const missing = Math.max(0, MIN_RANGE - (high - low)) / 2;
  return { low: low - missing, high: high + missing };
}

/** The contour at evenly spaced moments. */
export function resample(points: PitchPoint[], count: number): number[] {
  if (!points.length) return [];
  const start = points[0].time;
  const length = points.at(-1)!.time - start;
  let index = 0;
  return Array.from({ length: count }, (_, step) => {
    const time = start + (length * step) / (count - 1);
    while (index < points.length - 2 && points[index + 1].time < time) index++;
    const a = points[index];
    const b = points[Math.min(index + 1, points.length - 1)];
    const share = b.time > a.time ? Math.min(1, Math.max(0, (time - a.time) / (b.time - a.time))) : 0;
    return a.pitch + (b.pitch - a.pitch) * share;
  });
}

const STEPS = 8;

/** Where each tone sits in the speaker's range (0 low, 1 high) as the syllable goes by. */
export const TONE_SHAPES: Record<1 | 2 | 3 | 4, number[][]> = {
  1: [[0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]],
  // Second tones often dip a little before they rise.
  2: [[0.35, 0.3, 0.3, 0.4, 0.55, 0.7, 0.8, 0.85], [0.6, 0.5, 0.4, 0.35, 0.4, 0.5, 0.62, 0.72]],
  // Third tones often stay low instead of rising again.
  3: [[0.35, 0.3, 0.2, 0.12, 0.08, 0.15, 0.3, 0.4], [0.45, 0.4, 0.28, 0.18, 0.1, 0.06, 0.05, 0.05]],
  4: [[0.95, 0.93, 0.85, 0.7, 0.5, 0.3, 0.15, 0.05]]
};

export interface ToneReading {
  tone: 1 | 2 | 3 | 4;
  /** The next closest tone. */
  other: 1 | 2 | 3 | 4;
  /** False when both fit about equally well. */
  sure: boolean;
}

/** The tone of one syllable said on its own. Null when too little of it was voiced. */
export function readTone(points: PitchPoint[], range: VoiceRange | null): ToneReading | null {
  if (points.length < 7) return null;
  // The first and last moments of a syllable wobble.
  const inner = points.slice(1, -1);
  const contour = resample(inner, STEPS);
  const span = range ? range.high - range.low : 10;
  const mean = contour.reduce((sum, value) => sum + value, 0) / STEPS;
  const fits = ([1, 2, 3, 4] as const).map((tone) => ({
    tone,
    distance: Math.min(...TONE_SHAPES[tone].map((shape) => {
      const shapeMean = shape.reduce((sum, value) => sum + value, 0) / STEPS;
      const bend = Math.sqrt(contour.reduce((sum, value, i) => sum + ((value - mean) / span - (shape[i] - shapeMean)) ** 2, 0) / STEPS);
      const height = range ? Math.abs((mean - range.low) / span - shapeMean) : 0;
      return bend + height * 0.35;
    }))
  })).sort((a, b) => a.distance - b.distance);
  return { tone: fits[0].tone, other: fits[1].tone, sure: fits[1].distance - fits[0].distance > 0.06 };
}

export interface MelodyComparison {
  /** How much the learner's pitch moves compared with the coach's: 1 is the same, 0.5 is half. */
  movement: number;
  /** -1 to 1: how closely the rises and falls line up. */
  match: number;
}

/** Compare a phrase with the coach's version. Height does not matter, only the shape. */
export function compareMelody(coach: PitchPoint[], learner: PitchPoint[]): MelodyComparison | null {
  if (coach.length < 15 || learner.length < 15) return null;
  const spread = (points: PitchPoint[]) => {
    const sorted = points.map((point) => point.pitch).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * 0.9)] - sorted[Math.floor(sorted.length * 0.1)];
  };
  const a = resample(coach, 40);
  const b = resample(learner, 40);
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const [ma, mb] = [mean(a), mean(b)];
  const product = a.reduce((sum, value, i) => sum + (value - ma) * (b[i] - mb), 0);
  const size = Math.sqrt(a.reduce((sum, value) => sum + (value - ma) ** 2, 0) * b.reduce((sum, value) => sum + (value - mb) ** 2, 0));
  return { movement: spread(learner) / Math.max(1, spread(coach)), match: size ? product / size : 0 };
}
