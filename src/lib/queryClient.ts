import { QueryClient } from '@tanstack/react-query';

/** Realtime events invalidate queries instantly; this interval is the fallback if the socket drops. */
export const FALLBACK_REFETCH_MS = 30_000;

/** After a read times out, poll slowly so a struggling database is not hit by every open screen. */
export const TIMEOUT_POLL_MS = 120_000;
/** Poll slower still once the same read has timed out repeatedly in a row. */
export const REPEATED_TIMEOUT_POLL_MS = 300_000;
/** Consecutive failures from which the slower repeated-timeout interval applies. */
const REPEATED_TIMEOUT_FAILURES = 2;

/** Gateway and proxy statuses that mean the request timed out before the database answered. */
const TIMEOUT_HTTP_STATUSES = new Set([408, 504, 522, 524]);
const TIMEOUT_MESSAGE = /statement timeout|upstream request timeout|timed? ?out|timeout|failed to fetch|networkerror/i;

/** True when a failed read ran out of time (Postgres 57014, a gateway timeout or a dropped fetch). */
export function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return typeof error === 'string' && TIMEOUT_MESSAGE.test(error);
  const cause = error as { code?: unknown; status?: unknown; message?: unknown };
  if (cause.code === '57014') return true;
  if (typeof cause.status === 'number' && TIMEOUT_HTTP_STATUSES.has(cause.status)) return true;
  return typeof cause.message === 'string' && TIMEOUT_MESSAGE.test(cause.message);
}

/** True only for a Postgres statement timeout; a dropped fetch still earns its single retry. */
export function isStatementTimeout(error: unknown): boolean {
  const cause = error as { code?: unknown; message?: unknown } | null;
  return cause?.code === '57014' || (typeof cause?.message === 'string' && /statement timeout/i.test(cause.message));
}

/** Poll interval for one query: the normal fallback, or a backoff while it keeps timing out. */
export function pollIntervalFor(state: { status: string; error: unknown; fetchFailureCount: number }): number {
  if (state.status !== 'error' || !isTimeoutError(state.error)) return FALLBACK_REFETCH_MS;
  return state.fetchFailureCount >= REPEATED_TIMEOUT_FAILURES ? REPEATED_TIMEOUT_POLL_MS : TIMEOUT_POLL_MS;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchInterval: (query) => pollIntervalFor(query.state), // pauses while the tab is hidden
      refetchOnWindowFocus: (query) => !(query.state.status === 'error' && isTimeoutError(query.state.error)),
      retry: (failures, error) => failures < 1 && !isStatementTimeout(error),
    },
    mutations: { retry: 0 },
  },
});
