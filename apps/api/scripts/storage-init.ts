/**
 * Creates the configured bucket if it doesn't exist yet (local SeaweedFS, or a
 * fresh production bucket). Reads the same env as the API.
 *
 *   pnpm --filter @way2meal/api storage:init
 */
import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { parseEnv } from '../src/config/env';

async function main(): Promise<void> {
  const env = parseEnv(process.env);
  if (env.STORAGE_DRIVER !== 's3') {
    console.error('STORAGE_DRIVER is not "s3"; nothing to do.');
    return;
  }
  const client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: env.S3_ACCESS_KEY!, secretAccessKey: env.S3_SECRET_KEY! },
  });
  try {
    await client.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
    console.error(`Bucket "${env.S3_BUCKET}" already exists.`);
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
    console.error(`Created bucket "${env.S3_BUCKET}".`);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
