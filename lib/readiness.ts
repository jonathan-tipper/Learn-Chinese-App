import { env, isDeployedRuntime, isSupabaseAuthEnabled, isSupabaseStoreEnabled } from "@/lib/env";
import { getSupabaseServiceClient } from "@/lib/supabase";

/** Coarse, non-sensitive reasons a request that saves learner work cannot be accepted. */
export type ReadinessFailure =
  | "auth_unconfigured"
  | "storage_unconfigured"
  | "schema_invalid"
  | "storage_unreachable";

export const SERVICE_UNAVAILABLE_MESSAGE = "Saving is unavailable right now. Please try again later.";

export class ServiceUnavailableError extends Error {
  readonly category: ReadinessFailure;

  constructor(category: ReadinessFailure) {
    super(SERVICE_UNAVAILABLE_MESSAGE);
    this.name = "ServiceUnavailableError";
    this.category = category;
  }
}

const SCHEMA_NAME_RE = /^[a-z_][a-z0-9_]{0,62}$/;
const PROBE_SUCCESS_TTL_MS = 60_000;
const PROBE_FAILURE_TTL_MS = 5_000;

/**
 * Configuration needed before a request may write or start inference. Local and test runs may
 * use the demo identity and process memory; deployed runs need Supabase auth and storage.
 */
export function checkConfiguration(): ReadinessFailure | null {
  if (isSupabaseStoreEnabled() && !SCHEMA_NAME_RE.test(env.supabaseDbSchema)) return "schema_invalid";
  if (!isDeployedRuntime()) return null;
  if (!isSupabaseAuthEnabled()) return "auth_unconfigured";
  if (!isSupabaseStoreEnabled()) return "storage_unconfigured";
  return null;
}

type ProbeResult = { failure: ReadinessFailure | null; expiresAt: number };
let cachedProbe: ProbeResult | null = null;
let inflightProbe: Promise<ReadinessFailure | null> | null = null;

function classifyProbeError(error: { code?: unknown; message?: unknown }): ReadinessFailure {
  const code = typeof error.code === "string" ? error.code : "";
  const message = typeof error.message === "string" ? error.message : "";
  // PGRST106: schema not exposed; PGRST205 / 42P01: table missing; 3F000: schema missing.
  if (["PGRST106", "PGRST205", "PGRST204", "42P01", "3F000"].includes(code)) return "schema_invalid";
  if (/schema must be one of|invalid schema|could not find the table|relation .* does not exist/i.test(message)) {
    return "schema_invalid";
  }
  return "storage_unreachable";
}

async function probeStorage(): Promise<ReadinessFailure | null> {
  try {
    const { error } = await getSupabaseServiceClient()
      .schema(env.supabaseDbSchema)
      .from("profiles")
      .select("user_id", { head: true })
      .limit(1);
    return error ? classifyProbeError(error) : null;
  } catch {
    return "storage_unreachable";
  }
}

async function checkStorage(now = Date.now()): Promise<ReadinessFailure | null> {
  if (!isSupabaseStoreEnabled()) return null;
  if (cachedProbe && cachedProbe.expiresAt > now) return cachedProbe.failure;
  inflightProbe ??= probeStorage().then((failure) => {
    cachedProbe = {
      failure,
      expiresAt: Date.now() + (failure ? PROBE_FAILURE_TTL_MS : PROBE_SUCCESS_TTL_MS)
    };
    return failure;
  }).finally(() => {
    inflightProbe = null;
  });
  return inflightProbe;
}

/** Full readiness: configuration first, then a cached probe of the configured schema. */
export async function checkReadiness(): Promise<ReadinessFailure | null> {
  return checkConfiguration() ?? (await checkStorage());
}

/** Throws a stable 503 error before any write or paid call when a required dependency is missing. */
export async function assertReady() {
  const failure = await checkReadiness();
  if (!failure) return;
  console.error(JSON.stringify({ event: "readiness_failed", category: failure }));
  throw new ServiceUnavailableError(failure);
}

export function resetReadinessCache() {
  cachedProbe = null;
  inflightProbe = null;
}
