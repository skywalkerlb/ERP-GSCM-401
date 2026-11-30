import type { RouteObject } from 'react-router-dom';
import { ACCESS } from '@/app/access';
import { lazyPage } from '@/app/lazyPage';

export const discountsRoutes: RouteObject[] = [
  { path: 'discount-codes', handle: { roles: ACCESS.manager }, lazy: lazyPage(() => import('./DiscountCodesPage')) },
];
