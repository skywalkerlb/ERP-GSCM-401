import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FALLBACK_REFETCH_MS } from '@/lib/queryClient';
import { keysForTopic } from '@/lib/realtimeTopics';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import { useAuth } from './useAuth';

export type ConnectionStatus = 'connecting' | 'live' | 'offline';

export const RealtimeStatusContext = createContext<ConnectionStatus>('connecting');

/** Use only for reads whose inputs have broadcast events. Clock-dependent reads keep polling. */
export function useEventRefresh() {
  const status = useContext(RealtimeStatusContext);
  return { refetchInterval: status === 'live' ? false as const : FALLBACK_REFETCH_MS, meta: { eventRefresh: true } };
}

/** A row of `app_events`. */
export interface AppEvent {
  id: number;
  topic: string;
  entity: string | null;
  entity_id: number | null;
  location_id: number | null;
  customer_id: number | null;
  actor_id: string | null;
  summary: string | null;
  at: string;
}

/**
 * One Supabase channel on INSERTs into `app_events`. Each event refreshes the query keys for its topic
 * (see src/lib/realtimeTopics.ts) and, when someone else caused it, shows a toast with its summary.
 * Call it once in a layout. The queryClient also refetches every 30 seconds as a fallback.
 */
export function useRealtimeInvalidation(options: { toasts?: boolean } = {}): { status: ConnectionStatus } {
  const { toasts = true } = options;
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user, profile } = useAuth();
  const businessId = profile?.business_id;
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const lastToast = useRef(0);
  const userId = user?.id ?? null;
  const customer = profile?.role === 'customer';

  useEffect(() => {
    setStatus('connecting');
    if (!isSupabaseConfigured || !userId || !businessId) return;
    let active = true;
    // Reads can finish before the initial join, or while reconnecting.
    let needsCatchUp = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pending = new Set<string>();
    const flush = () => {
      timer = undefined;
      const domains = new Set(pending);
      pending.clear();
      void queryClient.invalidateQueries({ predicate: q => domains.has(String(q.queryKey[0])) });
    };
    const channel = supabase
      .channel(`business:${businessId}:${customer ? `customer:${userId}` : 'events'}`, { config: { private: true } })
      .on('broadcast', { event: 'app-event' }, (message) => {
        const event = message.payload as AppEvent & { business_id?: string };
        if (!active || event.business_id !== businessId) return;
        for (const queryKey of keysForTopic(event.topic)) {
          pending.add(String(queryKey[0]));
        }
        timer ??= setTimeout(flush, 200);
        const now = Date.now();
        if (toasts && event.summary && event.actor_id && event.actor_id !== userId && now - lastToast.current > 800) {
          lastToast.current = now;
          toastRef.current.info(event.summary);
        }
      })
      .subscribe((s) => {
        if (!active) return;
        if (s === 'SUBSCRIBED') {
          setStatus('live');
          if (needsCatchUp) void queryClient.invalidateQueries({ predicate: q => q.meta?.eventRefresh === true });
          needsCatchUp = false;
        } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
          needsCatchUp = true;
          setStatus('offline');
        }
      });
    return () => {
      active = false;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, businessId, customer, queryClient, toasts]);

  return { status };
}
