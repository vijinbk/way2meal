import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

export const GATEWAY_KEY_HEADER = 'x-w2m-gateway-key';
export const CLIENT_IP_HEADER = 'x-w2m-client-ip';

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Who the /auth rate limit counts against. Normally the caller's IP. The
 * website's server calls /auth on behalf of every customer, so it sends the
 * shared secret plus the customer's IP, and that IP is used instead. Without
 * the right secret the header is ignored, so nobody else can pick their own key.
 */
export function gatewayTracker(secret: string | undefined) {
  return (req: Record<string, unknown>): string => {
    const ip = typeof req.ip === 'string' ? req.ip : '';
    if (!secret) return ip;
    const headers = (req.headers ?? {}) as Record<string, string | string[] | undefined>;
    const key = headers[GATEWAY_KEY_HEADER];
    const client = headers[CLIENT_IP_HEADER];
    if (typeof key !== 'string' || typeof client !== 'string') return ip;
    if (!sameSecret(key, secret) || isIP(client.trim()) === 0) return ip;
    return `client:${client.trim()}`;
  };
}
