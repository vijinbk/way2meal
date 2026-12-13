import { CLIENT_IP_HEADER, GATEWAY_KEY_HEADER, gatewayTracker } from './gateway-tracker';

const secret = 's'.repeat(40);
const req = (headers: Record<string, string> = {}) => ({ ip: '10.0.0.1', headers });

describe('gatewayTracker', () => {
  it('uses the caller IP when no secret is configured', () => {
    const track = gatewayTracker(undefined);
    expect(track(req({ [GATEWAY_KEY_HEADER]: secret, [CLIENT_IP_HEADER]: '1.2.3.4' }))).toBe(
      '10.0.0.1',
    );
  });

  it("uses the customer's IP when the website sends the right secret", () => {
    const track = gatewayTracker(secret);
    expect(track(req({ [GATEWAY_KEY_HEADER]: secret, [CLIENT_IP_HEADER]: '1.2.3.4' }))).toBe(
      'client:1.2.3.4',
    );
    expect(track(req({ [GATEWAY_KEY_HEADER]: secret, [CLIENT_IP_HEADER]: '2001:db8::1' }))).toBe(
      'client:2001:db8::1',
    );
  });

  it('ignores the client IP header with a wrong or missing secret', () => {
    const track = gatewayTracker(secret);
    expect(track(req({ [GATEWAY_KEY_HEADER]: 'nope', [CLIENT_IP_HEADER]: '1.2.3.4' }))).toBe(
      '10.0.0.1',
    );
    expect(track(req({ [CLIENT_IP_HEADER]: '1.2.3.4' }))).toBe('10.0.0.1');
  });

  it('ignores a client IP that is not an IP address', () => {
    const track = gatewayTracker(secret);
    expect(track(req({ [GATEWAY_KEY_HEADER]: secret, [CLIENT_IP_HEADER]: 'anything' }))).toBe(
      '10.0.0.1',
    );
  });
});
