import { ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import type { DeliveryErrorCode } from '@way2meal/shared';

/**
 * A refusal the customer can understand and the app can act on:
 * { statusCode, error, code, message }. Defaults to 409 Conflict.
 */
export function domainError(
  code: DeliveryErrorCode,
  message: string,
  status = HttpStatus.CONFLICT,
): HttpException {
  if (status === HttpStatus.CONFLICT) {
    return new ConflictException({ statusCode: status, error: 'Conflict', code, message });
  }
  return new HttpException({ statusCode: status, code, message }, status);
}
