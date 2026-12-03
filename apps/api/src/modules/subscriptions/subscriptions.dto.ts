import {
  dateRangeQuerySchema,
  deliveryUpdateSchema,
  skipRangeSchema,
  subscriptionCreateSchema,
} from '@way2meal/shared';
import { createZodDto } from 'nestjs-zod';

export class SubscriptionCreateDto extends createZodDto(subscriptionCreateSchema) {}
export class SkipRangeDto extends createZodDto(skipRangeSchema) {}
export class DeliveryUpdateDto extends createZodDto(deliveryUpdateSchema) {}
export class DeliveriesQueryDto extends createZodDto(dateRangeQuerySchema) {}
