export type MattermostApiMethod = "GET" | "POST" | "PUT" | "DELETE";

export class ApiRequestTimeoutError extends Error {
  constructor(readonly stage: "queue" | "network", timeoutMs: number) {
    super(`mattermost_api_timeout:${stage}:${timeoutMs}`);
    this.name = "ApiRequestTimeoutError";
  }
}

export class MattermostTransportError extends Error {
  constructor(cause: TypeError) {
    super("mattermost_transport_failed", { cause });
    this.name = "MattermostTransportError";
  }
}

export function isTransientMattermostFailure(error: unknown): boolean {
  if (error instanceof MattermostTransportError || error instanceof ApiRequestTimeoutError) return true;
  const status = getMattermostApiErrorStatus(error);
  return status === 408 || status === 429 || (status !== null && status >= 500 && status <= 599);
}

export class MattermostApiError extends Error {
  readonly method: MattermostApiMethod;
  readonly pathname: string;
  readonly status: number;

  constructor(method: MattermostApiMethod, pathname: string, status: number) {
    // Keep the message machine-oriented so presentation layers must localize it.
    // The numeric status remains present for compatibility with legacy /401/
    // checks while callers migrate to getMattermostApiErrorStatus().
    super(`mattermost_api_error:${status}:${method}:${pathname}`);
    this.name = "MattermostApiError";
    this.method = method;
    this.pathname = pathname;
    this.status = status;
  }
}

export function getMattermostApiErrorStatus(error: unknown): number | null {
  return error instanceof MattermostApiError ? error.status : null;
}

export function isMattermostApiError(error: unknown): error is MattermostApiError {
  return error instanceof MattermostApiError;
}
