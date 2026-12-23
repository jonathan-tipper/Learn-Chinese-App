import { DEFAULT_COMPLEX_MODEL, DEFAULT_SIMPLE_MODEL, modelOrDefault } from "@/lib/models";

export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  supabaseDbSchema: process.env.SUPABASE_DB_SCHEMA ?? "learn_chinese",
  langGraphPostgresUrl: process.env.LANGGRAPH_POSTGRES_URL ?? "",
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() ?? "",
  openaiSimpleModel: modelOrDefault(process.env.OPENAI_SIMPLE_MODEL, DEFAULT_SIMPLE_MODEL),
  openaiComplexModel: modelOrDefault(process.env.OPENAI_COMPLEX_MODEL, DEFAULT_COMPLEX_MODEL),
  openaiTerraReasoningEffort: process.env.OPENAI_TERRA_REASONING_EFFORT?.trim() === "xhigh" ? "xhigh" : "high",
  openaiTtsVoice: process.env.OPENAI_TTS_VOICE?.trim() || "marin",
  vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? "",
  vapidSubject: process.env.VAPID_SUBJECT ?? "",
  cronSecret: process.env.CRON_SECRET ?? "",
} as const;

export function isSupabaseStoreEnabled() {
  return Boolean(env.supabaseUrl && env.supabaseServiceRoleKey);
}

export function isSupabaseAuthEnabled() {
  return Boolean(env.supabaseUrl && (env.supabaseAnonKey || env.supabaseServiceRoleKey));
}

export function isOpenAIEnabled() {
  return Boolean(env.openaiApiKey);
}

export function isPushEnabled() {
  return Boolean(env.vapidPublicKey && env.vapidPrivateKey && env.vapidSubject);
}

export type RuntimeMode = "local" | "test" | "preview" | "production";

/**
 * Where this server process runs. Preview and production are deployed modes: they need
 * verified identity and durable storage, and ignore every demo switch.
 */
export function resolveRuntimeMode(source: Record<string, string | undefined> = process.env): RuntimeMode {
  const nodeEnv = source.NODE_ENV?.trim();
  const vercelEnv = source.VERCEL_ENV?.trim();
  if (nodeEnv === "test") return "test";
  if (vercelEnv === "preview") return "preview";
  if (nodeEnv === "production" || vercelEnv === "production") return "production";
  return "local";
}

export function isDeployedRuntime(source: Record<string, string | undefined> = process.env) {
  const mode = resolveRuntimeMode(source);
  return mode === "preview" || mode === "production";
}

export function isDevAuthFallbackEnabled() {
  // Never let a copied development flag authorise paid calls in a deployed build.
  if (isDeployedRuntime()) return false;
  const raw = process.env.ALLOW_DEV_AUTH_FALLBACK?.trim().toLowerCase();
  return !raw || ["1", "true", "yes", "on"].includes(raw);
}
