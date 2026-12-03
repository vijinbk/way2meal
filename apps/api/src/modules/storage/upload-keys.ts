import { randomUUID } from 'node:crypto';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

/** Keys are namespaced by owner so a customer can only attach files they uploaded. */
export function paymentScreenshotKey(userId: string, contentType: string): string {
  return `payments/${userId}/${randomUUID()}.${EXTENSIONS[contentType] ?? 'bin'}`;
}

export function isOwnPaymentScreenshotKey(userId: string, key: string): boolean {
  return (
    /^payments\/[^/]+\/[0-9a-f-]{36}\.(jpg|png|webp|heic)$/.test(key) &&
    key.startsWith(`payments/${userId}/`)
  );
}
