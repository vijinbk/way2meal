import type { PlanKind, Role, Slot } from '@way2meal/shared';

/** GET /me */
export interface Profile {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  role: Role;
  dietaryNote: string | null;
  defaultFlavourId: string | null;
}

/** GET /plans */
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

/** GET /flavours */
export interface FlavourOption {
  id: string;
  name: string;
}

/** GET /addons */
export interface AddOnOption {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  pricePaise: number;
  slots: Slot[];
}
