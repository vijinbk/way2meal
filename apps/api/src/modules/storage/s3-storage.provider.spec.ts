import { FixedClock } from '../../common/clock/clock';
import { DisabledStorageProvider, S3StorageProvider } from './s3-storage.provider';
import { isOwnPaymentScreenshotKey, paymentScreenshotKey } from './upload-keys';

const provider = new S3StorageProvider(
  {
    endpoint: 'http://localhost:9000',
    region: 'auto',
    bucket: 'way2meal',
    accessKeyId: 'test-key',
    secretAccessKey: 'test-secret',
    forcePathStyle: true,
  },
  new FixedClock('2026-11-12T10:30:00+05:30'),
);

describe('S3StorageProvider', () => {
  it('creates a presigned POST that pins content type and caps the size', async () => {
    const ticket = await provider.createUploadTicket(
      'payments/u1/abc.jpg',
      'image/jpeg',
      5_000_000,
    );
    expect(ticket.url).toBe('http://localhost:9000/way2meal');
    expect(ticket.fields).toMatchObject({
      key: 'payments/u1/abc.jpg',
      'Content-Type': 'image/jpeg',
    });
    const policy = JSON.parse(Buffer.from(ticket.fields.Policy!, 'base64').toString('utf8')) as {
      conditions: unknown[];
    };
    expect(policy.conditions).toEqual(
      expect.arrayContaining([
        ['content-length-range', 1, 5_000_000],
        ['eq', '$Content-Type', 'image/jpeg'],
      ]),
    );
    expect(ticket.expiresAt).toBe('2026-11-12T05:10:00.000Z');
  });

  it('signs short-lived read URLs', async () => {
    const url = new URL(await provider.signedReadUrl('payments/u1/abc.jpg'));
    expect(url.pathname).toBe('/way2meal/payments/u1/abc.jpg');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('the disabled provider explains that screenshots are optional', () => {
    expect(() => new DisabledStorageProvider().createUploadTicket()).toThrow(
      /without a screenshot/,
    );
  });
});

describe('upload keys', () => {
  it('are namespaced by owner and only accepted from that owner', () => {
    const key = paymentScreenshotKey('user1', 'image/png');
    expect(key).toMatch(/^payments\/user1\/[0-9a-f-]{36}\.png$/);
    expect(isOwnPaymentScreenshotKey('user1', key)).toBe(true);
    expect(isOwnPaymentScreenshotKey('user2', key)).toBe(false);
    expect(isOwnPaymentScreenshotKey('user1', 'payments/user1/../user2/x.png')).toBe(false);
  });
});
