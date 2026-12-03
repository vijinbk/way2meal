import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AddressView,
  DeliveryView,
  PlanKind,
  PublicConfig,
  ResolvedMenu,
  Role,
  Slot,
  SubscriptionDetail,
  SubscriptionView,
} from '@way2meal/shared';
import { useAuth } from './auth-store';
import { api } from './api';

export interface Profile {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  role: Role;
  dietaryNote: string | null;
  defaultFlavourId: string | null;
}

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

export const useProfile = () => {
  const signedIn = useAuth((s) => s.tokens !== null);
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api<Profile>('/me', { auth: true }),
    enabled: signedIn,
  });
};

// ───────────── M3: plans, subscriptions, deliveries, addresses ─────────────

export interface PlanOption {
  id: string;
  name: string;
  kind: PlanKind;
  slot: Slot;
  mealCount: number;
  pricePaise: number;
  maxSkips: number;
  validityDays: number;
}

export interface FlavourOption {
  id: string;
  name: string;
}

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

export const useAddresses = () => {
  const signedIn = useAuth((s) => s.tokens !== null);
  return useQuery({
    queryKey: ['addresses'],
    queryFn: () => api<AddressView[]>('/me/addresses', { auth: true }),
    enabled: signedIn,
  });
};

export const useSubscriptions = () => {
  const signedIn = useAuth((s) => s.tokens !== null);
  return useQuery({
    queryKey: ['subscriptions'],
    queryFn: () => api<SubscriptionView[]>('/subscriptions', { auth: true }),
    enabled: signedIn,
  });
};

export const useSubscription = (id: string) =>
  useQuery({
    queryKey: ['subscriptions', id],
    queryFn: () => api<SubscriptionDetail>(`/subscriptions/${id}`, { auth: true }),
  });

export const useMyDeliveries = (from: string, to: string) => {
  const signedIn = useAuth((s) => s.tokens !== null);
  return useQuery({
    queryKey: ['deliveries', from, to],
    queryFn: () => api<DeliveryView[]>(`/deliveries?from=${from}&to=${to}`, { auth: true }),
    enabled: signedIn,
  });
};

/** After any change to plans or meals, refresh everything that shows them. */
export function useInvalidateMeals() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['subscriptions'] }),
      qc.invalidateQueries({ queryKey: ['deliveries'] }),
      qc.invalidateQueries({ queryKey: ['payments'] }),
    ]);
}
