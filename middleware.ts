/**
 * Vercel Routing / Edge Middleware — Feature-Flagged Origin Anti-Bypass Guard.
 *
 * Enforcement is GATED OFF by default and only activates when BOTH environment
 * variables are explicitly configured:
 *   - NETBOUNCE_GATEWAY_ENFORCE === "true"
 *   - NETBOUNCE_GATEWAY_SECRET is a non-empty string
 *
 * Intentionally omits `config.matcher` exclusions so EVERY incoming route
 * (including "/", "/auth", "/api/*", and static assets) must carry the valid
 * gateway secret header when enforcement is enabled.
 */

const GATEWAY_HEADER = 'x-netbounce-gateway-secret';

/**
 * Constant-time string comparison resistant to timing side-channels.
 * Uses Web Crypto SHA-256 digests (fixed 32-byte comparison) when available,
 * with a constant-time length-normalized XOR fallback.
 */
async function constantTimeEqual(provided: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const providedBytes = encoder.encode(provided);
  const expectedBytes = encoder.encode(expected);

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const [providedDigest, expectedDigest] = await Promise.all([
      globalThis.crypto.subtle.digest('SHA-256', providedBytes),
      globalThis.crypto.subtle.digest('SHA-256', expectedBytes),
    ]);

    const a = new Uint8Array(providedDigest);
    const b = new Uint8Array(expectedDigest);
    let diff = providedBytes.length ^ expectedBytes.length;

    for (let i = 0; i < a.length; i++) {
      diff |= a[i] ^ b[i];
    }

    return diff === 0;
  }

  const maxLen = Math.max(providedBytes.length, expectedBytes.length);
  let diff = providedBytes.length ^ expectedBytes.length;

  for (let i = 0; i < maxLen; i++) {
    const byteA = i < providedBytes.length ? providedBytes[i] : 0;
    const byteB = i < expectedBytes.length ? expectedBytes[i] : 0;
    diff |= byteA ^ byteB;
  }

  return diff === 0;
}

function passThroughResponse(): Response {
  return new Response(null, {
    headers: {
      'x-middleware-next': '1',
    },
  });
}

function forbiddenResponse(): Response {
  return new Response('Forbidden', {
    status: 403,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export default async function middleware(request: Request): Promise<Response> {
  // Explicit property access required for Vercel Edge/Routing env injection
  const enforceFlag = process.env.NETBOUNCE_GATEWAY_ENFORCE;
  const expectedSecret = process.env.NETBOUNCE_GATEWAY_SECRET;

  // Safe default: pass all requests through unchanged unless explicitly armed
  if (enforceFlag !== 'true' || !expectedSecret || expectedSecret.trim().length === 0) {
    return passThroughResponse();
  }

  const providedSecret = request.headers.get(GATEWAY_HEADER);
  if (!providedSecret) {
    return forbiddenResponse();
  }

  const isAuthorized = await constantTimeEqual(providedSecret, expectedSecret);
  if (!isAuthorized) {
    return forbiddenResponse();
  }

  return passThroughResponse();
}
