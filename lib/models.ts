import type { ModelSelectionMode } from "@/lib/types";

export const DEFAULT_SIMPLE_MODEL = "gpt-6-luna";
export const DEFAULT_COMPLEX_MODEL = "gpt-6.1-terra";
export const TEXT_MODELS = [DEFAULT_SIMPLE_MODEL, DEFAULT_COMPLEX_MODEL] as const;
export type TextModel = typeof TEXT_MODELS[number];
export const SPEECH_MODEL = "gpt-realtime-2.1-mini";
/** Hears speech literally. Models that are given a language or a prompt repair more of the learner's mistakes. */
export const TRANSCRIPTION_MODEL = "gpt-transcribe";
export const SPEECH_VOICES = ["marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse"] as const;

export function isTextModel(value: unknown): value is TextModel {
  return TEXT_MODELS.some((model) => model === value);
}

export function modelOrDefault(value: unknown, fallback: TextModel): TextModel {
  return isTextModel(value) ? value : fallback;
}

export type ActivityComplexity = "simple" | "complex";

export interface ModelPreferences {
  preferredSimpleModel?: string;
  preferredComplexModel?: string;
}

export function classifyActivityComplexity(input: { message: string; intent?: string }): ActivityComplexity {
  const text = `${input.message} ${input.intent ?? ""}`.toLowerCase();

  // An example or pinyin request can also be a grammar question.
  if (/\b(grammar|grammatical|syntax|sentence structure|word order|curriculum|plan|planning)\b|语法|語法|句型|语序|語序|学习计划|學習計劃/u.test(text)) {
    return "complex";
  }
  if (/\b(explain|why|compare|differences?|analy[sz]e|corrections?|advanced)\b|为什么|為什麼|区别|區別/u.test(text)) {
    return "complex";
  }

  return text.length > 220 ? "complex" : "simple";
}

export function resolveTutorModel(input: {
  message: string;
  intent?: string;
  selectionMode?: ModelSelectionMode;
  customModel?: string;
  modelPreferences?: ModelPreferences;
  defaultSimpleModel?: TextModel;
  defaultComplexModel?: TextModel;
}) {
  const preferredSimple = modelOrDefault(input.modelPreferences?.preferredSimpleModel, input.defaultSimpleModel ?? DEFAULT_SIMPLE_MODEL);
  const preferredComplex = modelOrDefault(input.modelPreferences?.preferredComplexModel, input.defaultComplexModel ?? DEFAULT_COMPLEX_MODEL);
  const customModel = input.customModel;

  if (input.selectionMode === "custom") {
    if (!isTextModel(customModel)) {
      throw new Error("Choose a supported OpenAI model.");
    }
    return { model: customModel, complexity: classifyActivityComplexity(input), strategy: "custom" as const };
  }

  if (input.selectionMode === "simple") {
    return { model: preferredSimple, complexity: "simple" as const, strategy: "forced_simple" as const };
  }

  if (input.selectionMode === "complex") {
    return { model: preferredComplex, complexity: "complex" as const, strategy: "forced_complex" as const };
  }

  const complexity = classifyActivityComplexity(input);
  return {
    model: complexity === "complex" ? preferredComplex : preferredSimple,
    complexity,
    strategy: "auto" as const
  };
}
