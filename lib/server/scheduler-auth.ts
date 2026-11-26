import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { scheduledSlot } from '../schedule';
import { ApiError } from './http';

export const NATIVE_CRON_PATH = '/api/search/scheduled';
export const NATIVE_EVALUATION_PATH = '/api/search/evaluate-native';
type NativePath = typeof NATIVE_CRON_PATH | typeof NATIVE_EVALUATION_PATH;
export const NATIVE_CRON_MAX_AGE_MS = 5 * 60 * 1000;
export const NATIVE_CRON_HEADERS = {
  timestamp: 'x-job-hunter-timestamp',
  nonce: 'x-job-hunter-nonce',
  signature: 'x-job-hunter-signature',
} as const;

const payloadSchema = z.strictObject({
  version: z.literal(1),
  timestamp: z.string().regex(/^\d{10}$/),
  nonce: z.uuid(),
  slot: z.string().max(80).nullable(),
});
export type NativeCronPayload = z.infer<typeof payloadSchema>;

function cronOrigin(appUrl: string) {
  let url: URL;
  try { url = new URL(appUrl); } catch { throw new ApiError(503, 'The native scheduler origin is not configured correctly.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) {
    throw new ApiError(503, 'The native scheduler requires the exact HTTPS application origin.');
  }
  return url.origin;
}

export function nativeCronConfigured() {
  return Boolean(process.env.APP_URL && process.env.SUPABASE_CRON_SECRET && Buffer.byteLength(process.env.SUPABASE_CRON_SECRET) >= 32);
}

/** SQL uses this exact versioned newline-separated message; JSON key order is irrelevant. */
export function nativeCronSlot(date: Date, path: NativePath = NATIVE_CRON_PATH) {
  return path === NATIVE_EVALUATION_PATH ? `evaluation:${date.toISOString().slice(0, 16)}Z` : scheduledSlot(date);
}

export function canonicalCronMessage(payload: NativeCronPayload, appUrl: string, path: NativePath = NATIVE_CRON_PATH) {
  if (path !== NATIVE_CRON_PATH && path !== NATIVE_EVALUATION_PATH) throw new ApiError(503, 'Unsupported native scheduler endpoint.');
  return ['job-hunter-cron-v1', 'POST', cronOrigin(appUrl), path, payload.timestamp, payload.nonce, payload.slot ?? '-'].join('\n');
}

export function nativeCronSignature(payload: NativeCronPayload, appUrl: string, secret: string, path: NativePath = NATIVE_CRON_PATH) {
  if (Buffer.byteLength(secret) < 32 || Buffer.byteLength(secret) > 512 || /[\r\n]/.test(secret)) throw new ApiError(503, 'The native scheduler secret is missing or invalid.');
  return `v1=${createHmac('sha256', secret).update(canonicalCronMessage(payload, appUrl, path), 'utf8').digest('hex')}`;
}

export async function verifyNativeCronRequest(
  request: Request,
  options: { appUrl?: string; secret?: string; now?: Date; path?: NativePath } = {},
): Promise<NativeCronPayload> {
  const appUrl = options.appUrl ?? process.env.APP_URL;
  const secret = options.secret ?? process.env.SUPABASE_CRON_SECRET;
  if (!appUrl || !secret) throw new ApiError(503, 'Native Supabase scheduling is not configured.');
  const origin = cronOrigin(appUrl);
  const path = options.path ?? NATIVE_CRON_PATH;
  const url = new URL(request.url);
  const reject = () => new ApiError(401, 'Native scheduler authentication could not be verified.');
  if (request.method !== 'POST' || url.origin !== origin || url.pathname !== path || url.search) throw reject();
  const timestamp = request.headers.get(NATIVE_CRON_HEADERS.timestamp);
  const nonce = request.headers.get(NATIVE_CRON_HEADERS.nonce);
  const signature = request.headers.get(NATIVE_CRON_HEADERS.signature);
  if (!timestamp || !nonce || !signature || !/^v1=[0-9a-f]{64}$/.test(signature)) throw reject();
  if (Number(request.headers.get('content-length') || 0) > 4096) throw reject();
  const body = await request.text();
  if (Buffer.byteLength(body) > 4096) throw reject();
  let parsed: z.ZodSafeParseResult<NativeCronPayload>;
  try { parsed = payloadSchema.safeParse(JSON.parse(body)); } catch { throw reject(); }
  if (!parsed.success || parsed.data.timestamp !== timestamp || parsed.data.nonce !== nonce) throw reject();
  const time = Number(timestamp) * 1000;
  const now = options.now ?? new Date();
  if (!Number.isSafeInteger(time) || Math.abs(now.getTime() - time) > NATIVE_CRON_MAX_AGE_MS) throw reject();
  // This also allows a signed null-slot health check, which cannot trigger collection.
  const signedSlot = nativeCronSlot(new Date(time), path);
  if (parsed.data.slot !== signedSlot || (path === NATIVE_CRON_PATH && parsed.data.slot !== scheduledSlot(now))) throw reject();
  const expected = nativeCronSignature(parsed.data, appUrl, secret, path);
  if (!timingSafeEqual(Buffer.from(signature, 'ascii'), Buffer.from(expected, 'ascii'))) throw reject();
  return parsed.data;
}
