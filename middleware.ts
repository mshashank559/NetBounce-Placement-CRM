/**
 * Vercel Routing / Edge Middleware — DIRECT_VERCEL_MIDDLEWARE Mode
 * (NetBounce Control Center Live Access Gate)
 *
 * Enforcement is GATED OFF by default and only activates when:
 *   - NETBOUNCE_GATEWAY_ENFORCE === "true"
 *
 * When enabled:
 *   1. Control Center probe (`x-edge-gate-probe: 1`) verifies the gateway secret
 *      and required Supabase env vars, returning `204` + `x-edge-gate-status: ready`.
 *   2. Normal visitors do NOT need `x-netbounce-gateway-secret`; middleware checks
 *      Supabase `get_edge_access_status` RPC for `new URL(request.url).hostname`.
 *      If `registration_status === "ACTIVE"` and `access_status === "OFF"`,
 *      returns an unbranded Chrome-style HTTP 503 page.
 *   3. Fails open (`x-middleware-next: 1`) when `ON`, unregistered, or DB unreachable.
 *
 * Intentionally omits `config.matcher` exclusions so EVERY incoming route
 * (including "/", "/auth", and "/api/*") is evaluated.
 */

const GATEWAY_SECRET_HEADER = 'x-netbounce-gateway-secret';
const PROBE_HEADER = 'x-edge-gate-probe';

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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function connectionRefusedHtmlResponse(hostname: string): Response {
  const safeHost = escapeHtml(hostname || 'this site');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHost}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #5f6368;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      display: flex;
      justify-content: center;
    }
    main {
      width: 100%;
      max-width: 600px;
      margin: 14vh 24px 0;
    }
    .icon {
      width: 48px;
      height: 48px;
      margin-bottom: 24px;
      color: #5f6368;
    }
    h1 {
      margin: 0 0 14px;
      font-size: 24px;
      font-weight: 500;
      color: #202124;
      line-height: 1.3;
    }
    p {
      margin: 0 0 14px;
      font-size: 15px;
      line-height: 1.6;
    }
    p strong {
      color: #202124;
      font-weight: 600;
    }
    ul {
      margin: 8px 0 18px 20px;
      padding: 0;
      font-size: 15px;
      line-height: 1.7;
    }
    .code {
      font-size: 12px;
      letter-spacing: 0.04em;
      color: #5f6368;
      margin-bottom: 28px;
    }
    .actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    button {
      font-family: inherit;
      font-size: 14px;
      font-weight: 500;
      border-radius: 9999px;
      padding: 9px 22px;
      cursor: pointer;
    }
    .btn-details {
      background: #ffffff;
      color: #1a73e8;
      border: 1px solid #dadce0;
    }
    .btn-details:hover {
      background: #f8f9fa;
    }
    .btn-reload {
      background: #1a73e8;
      color: #ffffff;
      border: 1px solid #1a73e8;
    }
    .btn-reload:hover {
      background: #1765cc;
    }
    .details-box {
      display: none;
      margin-top: 20px;
      padding: 14px 16px;
      background: #f8f9fa;
      border-radius: 8px;
      font-size: 13px;
      color: #5f6368;
    }
    .details-box.open {
      display: block;
    }
  </style>
</head>
<body>
  <main>
    <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
      <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z" />
      <path d="M14 2v5h5" />
      <circle cx="9.5" cy="13" r="0.8" fill="currentColor" />
      <circle cx="14.5" cy="13" r="0.8" fill="currentColor" />
      <path d="M9.5 17.5c1.5-1.2 3.5-1.2 5 0" />
    </svg>
    <h1>This site can’t be reached</h1>
    <p><strong>${safeHost}</strong> refused to connect.</p>
    <p>Try:</p>
    <ul>
      <li>Checking the connection</li>
      <li>Checking the proxy and the firewall</li>
    </ul>
    <div class="code">ERR_CONNECTION_REFUSED</div>
    <div class="actions">
      <button type="button" class="btn-details" onclick="document.getElementById('d').classList.toggle('open')">Details</button>
      <button type="button" class="btn-reload" onclick="window.location.reload()">Reload</button>
    </div>
    <div id="d" class="details-box">Check your network connection or contact your network administrator if the problem persists.</div>
  </main>
</body>
</html>`;

  return new Response(html, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
    },
  });
}

interface EdgeAccessStatusRow {
  registration_status?: string | null;
  access_status?: string | null;
}

export default async function middleware(request: Request): Promise<Response> {
  // Explicit property access required for Vercel Edge/Routing env injection
  const enforceFlag = process.env.NETBOUNCE_GATEWAY_ENFORCE;
  if (enforceFlag !== 'true') {
    return passThroughResponse();
  }

  const supabaseUrl = process.env.NETBOUNCE_CONTROL_SUPABASE_URL?.trim() || '';
  const supabaseAnonKey = process.env.NETBOUNCE_CONTROL_SUPABASE_ANON_KEY?.trim() || '';

  // 2. Authenticated Control Center Verification Probe
  if (request.headers.get(PROBE_HEADER) === '1') {
    const expectedSecret = process.env.NETBOUNCE_GATEWAY_SECRET || '';
    const providedSecret = request.headers.get(GATEWAY_SECRET_HEADER) || '';

    if (
      expectedSecret.length === 0 ||
      providedSecret.length === 0 ||
      !(await constantTimeEqual(providedSecret, expectedSecret))
    ) {
      return forbiddenResponse();
    }

    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response('Service Unavailable', {
        status: 503,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    }

    return new Response(null, {
      status: 204,
      headers: {
        'x-edge-gate-status': 'ready',
        'cache-control': 'no-store',
      },
    });
  }

  // 3. Live ON/OFF Check for Normal Direct Visitors (fail-open if unconfigured/unreachable)
  if (!supabaseUrl || !supabaseAnonKey) {
    return passThroughResponse();
  }

  const targetHostname = new URL(request.url).hostname;
  const rpcUrl = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/get_edge_access_status`;

  try {
    const rpcResponse = await fetch(rpcUrl, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ target_hostname: targetHostname }),
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });

    if (!rpcResponse.ok) {
      return passThroughResponse();
    }

    const rows = (await rpcResponse.json()) as EdgeAccessStatusRow[];
    const statusRow = Array.isArray(rows) ? rows[0] : undefined;

    if (statusRow?.registration_status === 'ACTIVE' && statusRow?.access_status === 'OFF') {
      return connectionRefusedHtmlResponse(targetHostname);
    }
  } catch {
    // Fail open when DB is unreachable or times out
    return passThroughResponse();
  }

  return passThroughResponse();
}
