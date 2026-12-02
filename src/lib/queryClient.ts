import { QueryClient } from '@tanstack/react-query';

/** Realtime events invalidate queries instantly; this interval is the fallback if the socket drops. */
export const FALLBACK_REFETCH_MS = 30_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchInterval: FALLBACK_REFETCH_MS, // pauses while the tab is hidden
      refetchOnWindowFocus: true,
      retry: (failures, error) => {
        const cause = error as { code?: string; message?: string } | null;
        return failures < 1 && cause?.code !== '57014'
          && cause?.message !== 'canceling statement due to statement timeout';
      },
    },
    mutations: { retry: 0 },
  },
});
