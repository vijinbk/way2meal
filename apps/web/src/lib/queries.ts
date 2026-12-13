'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AddressView,
  DeliveryView,
  NotificationView,
  OrderView,
  PaymentDetail,
  PublicConfig,
  ResolvedMenu,
  SubscriptionDetail,
  SubscriptionView,
} from '@way2meal/shared';
import { api } from './api';
import type { AddOnOption, FlavourOption, PlanOption, Profile } from './types';

// Same queries as the Android app (apps/mobile/src/lib/queries.ts), through the web gateway.

export const useConfig = () =>
  useQuery({
    queryKey: ['config'],
    queryFn: () => api<PublicConfig>('/config'),
    staleTime: 5 * 60_000,
  });

export const useMenu = (from: string, to: string) =>
  useQuery({
    queryKey: ['menu', from, to],
    queryFn: () => api<ResolvedMenu[]>(`/menu?from=${from}&to=${to}`),
    staleTime: 60_000,
  });

export const useProfile = () => useQuery({ queryKey: ['me'], queryFn: () => api<Profile>('/me') });

export const usePlans = () =>
  useQuery({
    queryKey: ['plans'],
    queryFn: () => api<PlanOption[]>('/plans'),
    staleTime: 5 * 60_000,
  });

export const useFlavours = () =>
  useQuery({
    queryKey: ['flavours'],
    queryFn: () => api<FlavourOption[]>('/flavours'),
    staleTime: 5 * 60_000,
  });

export const useAddOnOptions = () =>
  useQuery({
    queryKey: ['addons'],
    queryFn: () => api<AddOnOption[]>('/addons'),
    staleTime: 5 * 60_000,
  });

export const useAddresses = () =>
  useQuery({ queryKey: ['addresses'], queryFn: () => api<AddressView[]>('/me/addresses') });

export const useSubscriptions = () =>
  useQuery({
    queryKey: ['subscriptions'],
    queryFn: () => api<SubscriptionView[]>('/subscriptions'),
  });

export const useSubscription = (id: string) =>
  useQuery({
    queryKey: ['subscriptions', id],
    queryFn: () => api<SubscriptionDetail>(`/subscriptions/${id}`),
  });

export const useMyDeliveries = (from: string, to: string) =>
  useQuery({
    queryKey: ['deliveries', from, to],
    queryFn: () => api<DeliveryView[]>(`/deliveries?from=${from}&to=${to}`),
  });

export const useOrders = () =>
  useQuery({ queryKey: ['orders'], queryFn: () => api<OrderView[]>('/orders') });

export const usePayment = (id: string) =>
  useQuery({
    queryKey: ['payments', id],
    queryFn: () => api<PaymentDetail>(`/payments/${id}`),
  });

export const useNotifications = () =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ unread: number; items: NotificationView[] }>('/notifications'),
    refetchInterval: 60_000,
  });

/** After any change to plans or meals, refresh everything that shows them. */
export function useInvalidateMeals() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['subscriptions'] }),
      qc.invalidateQueries({ queryKey: ['deliveries'] }),
      qc.invalidateQueries({ queryKey: ['payments'] }),
      qc.invalidateQueries({ queryKey: ['orders'] }),
      qc.invalidateQueries({ queryKey: ['notifications'] }),
    ]);
}
