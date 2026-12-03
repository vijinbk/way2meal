'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface Me {
  id: string;
  name: string | null;
  phone: string;
  role: 'ADMIN' | 'KITCHEN' | 'DELIVERY' | 'CUSTOMER';
}

/** The signed-in staff member (role decides which pages show). */
export const useMe = () =>
  useQuery({ queryKey: ['/me'], queryFn: () => api<Me>('/me'), staleTime: 5 * 60_000 });
