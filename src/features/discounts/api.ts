import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryKeys';
import { useAuth } from '@/hooks/useAuth';
import type { DiscountCode } from '@/features/pos/discounts';

export interface ManagedDiscountCode extends DiscountCode { id: string; is_active: boolean }

export function useDiscountCodes() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: queryKeys.discounts.list({ businessId: profile?.business_id }),
    queryFn: async (): Promise<ManagedDiscountCode[]> => {
      const { data, error } = await supabase.from('discount_codes').select('id, name, code, percent, is_active').order('name');
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => ({ ...row, percent: Number(row.percent) }));
    },
  });
}

export async function saveDiscountCode(discount: Omit<ManagedDiscountCode, 'id'>, id: string | null): Promise<string> {
  const { data, error } = await supabase.rpc('save_discount_code', { p_discount: discount, p_id: id });
  if (error?.code === '23505') throw new Error('That code already exists. Choose another code.');
  if (error) throw new Error(error.message);
  return data as string;
}

export async function resolveDiscountCode(code: string): Promise<DiscountCode> {
  const { data, error } = await supabase.rpc('resolve_discount_code', { p_code: code.trim() }).abortSignal(AbortSignal.timeout(10_000));
  if (error) throw new Error(error.message);
  if (!data || typeof data.code !== 'string' || typeof data.name !== 'string' || !Number.isFinite(Number(data.percent)) || Number(data.percent) <= 0 || Number(data.percent) > 100) {
    throw new Error('Could not verify this code. Try again before taking payment.');
  }
  return { ...data, percent: Number(data.percent) };
}
