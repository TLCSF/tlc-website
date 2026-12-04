import type { SanityConfig, SanityConfigResult } from "../env";

export type ContentResult<T> = { ok: true; data: T } | { ok: false };
type Failure = Extract<SanityConfigResult, { ok: false }>["reason"] |
  "missing_read_token" | "invalid_read_token" | "request_failed";

export async function readSanityContent<T>(
  configuration: SanityConfigResult,
  token: string | undefined,
  read: (config: SanityConfig & { token: string }) => Promise<T>,
  logFailure: (reason: Failure) => void
): Promise<ContentResult<T>> {
  if (!configuration.ok) {
    logFailure(configuration.reason);
    return { ok: false };
  }

  // Restricted documents can appear as an empty result on an anonymous request.
  if (!token || /\s/.test(token)) {
    logFailure(token ? "invalid_read_token" : "missing_read_token");
    return { ok: false };
  }

  try {
    return { ok: true, data: await read({ ...configuration.config, token }) };
  } catch {
    // Provider errors can include request details. Report only a fixed reason code.
    logFailure("request_failed");
    return { ok: false };
  }
}
