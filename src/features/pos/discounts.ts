import type { OrderDiscount } from '@/types/domain';

export interface DiscountCode {
  code: string;
  name: string;
  percent: number;
}

export function codeOrderDiscount(discount: DiscountCode): OrderDiscount {
  return { type: 'pct', value: discount.percent, code: discount.code };
}
