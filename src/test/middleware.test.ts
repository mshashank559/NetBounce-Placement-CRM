import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import middleware from '../../middleware';

describe('DIRECT_VERCEL_MIDDLEWARE Access Gate', () => {
  const envKeys = [
    'NETBOUNCE_GATEWAY_ENFORCE',
    'NETBOUNCE_GATEWAY_SECRET',
    'NETBOUNCE_CONTROL_SUPABASE_URL',
    'NETBOUNCE_CONTROL_SUPABASE_ANON_KEY',
  ] as const;

  const originalEnv: Record<string, string | undefined> = {};
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    for (const key of envKeys) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
    vi.restoreAllMocks();
  });

  afterEach(() => {
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
    globalThis.fetch = originalFetch;
  });

  it('passes through all requests unchanged when NETBOUNCE_GATEWAY_ENFORCE is not "true"', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const res = await middleware(new Request('https://netbounce-placement-crm.vercel.app/auth'));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
    expect(fetchSpy).not.toHaveBeenCalled();

    process.env.NETBOUNCE_GATEWAY_ENFORCE = 'false';
    const resFalse = await middleware(new Request('https://netbounce-placement-crm.vercel.app/'));
    expect(resFalse.status).toBe(200);
    expect(resFalse.headers.get('x-middleware-next')).toBe('1');
  });

  describe('Control Center Verification Probe (x-edge-gate-probe: 1)', () => {
    beforeEach(() => {
      process.env.NETBOUNCE_GATEWAY_ENFORCE = 'true';
      process.env.NETBOUNCE_GATEWAY_SECRET = 'probe_secret_abc';
      process.env.NETBOUNCE_CONTROL_SUPABASE_URL = 'https://control-center.supabase.co';
      process.env.NETBOUNCE_CONTROL_SUPABASE_ANON_KEY = 'anon_key_123';
    });

    it('returns 204 with x-edge-gate-status: ready when probe secret and Supabase config are valid', async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy as unknown as typeof fetch;

      const res = await middleware(
        new Request('https://netbounce-placement-crm.vercel.app/', {
          headers: {
            'x-edge-gate-probe': '1',
            'x-netbounce-gateway-secret': 'probe_secret_abc',
          },
        })
      );

      expect(res.status).toBe(204);
      expect(res.headers.get('x-edge-gate-status')).toBe('ready');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('returns neutral 403 Forbidden when probe secret is missing or mismatched', async () => {
      for (const secret of [undefined, 'wrong_secret', 'probe_secret_ab', 'probe_secret_abc1']) {
        const headers: Record<string, string> = { 'x-edge-gate-probe': '1' };
        if (secret !== undefined) headers['x-netbounce-gateway-secret'] = secret;

        const res = await middleware(
          new Request('https://netbounce-placement-crm.vercel.app/auth', { headers })
        );

        expect(res.status).toBe(403);
        const text = await res.text();
        expect(text).toBe('Forbidden');
        expect(text.toLowerCase()).not.toContain('netbounce');
      }
    });

    it('does not report ready if Control Center Supabase env vars are missing', async () => {
      delete process.env.NETBOUNCE_CONTROL_SUPABASE_URL;

      const res = await middleware(
        new Request('https://netbounce-placement-crm.vercel.app/', {
          headers: {
            'x-edge-gate-probe': '1',
            'x-netbounce-gateway-secret': 'probe_secret_abc',
          },
        })
      );

      expect(res.status).toBe(503);
      expect(res.headers.get('x-edge-gate-status')).toBeNull();
    });
  });

  describe('Live ON/OFF Check for Normal Direct Visitors', () => {
    beforeEach(() => {
      process.env.NETBOUNCE_GATEWAY_ENFORCE = 'true';
      process.env.NETBOUNCE_GATEWAY_SECRET = 'probe_secret_abc';
      process.env.NETBOUNCE_CONTROL_SUPABASE_URL = 'https://control-center.supabase.co/';
      process.env.NETBOUNCE_CONTROL_SUPABASE_ANON_KEY = 'anon_key_123';
    });

    it('returns Chrome-style 503 page (no NetBounce branding) on "/", "/auth", and "/api/*" when ACTIVE + OFF', async () => {
      const fetchMock = vi.fn<typeof fetch>(async () =>
        new Response(
          JSON.stringify([{ registration_status: 'ACTIVE', access_status: 'OFF' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      globalThis.fetch = fetchMock;

      for (const path of ['/', '/auth', '/api/health']) {
        const res = await middleware(new Request(`https://crm.example.com${path}`));

        expect(res.status).toBe(503);
        expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
        expect(res.headers.get('cache-control')).toBe('no-store, no-cache, must-revalidate, max-age=0');

        const html = await res.text();
        expect(html).toContain('<title>crm.example.com</title>');
        expect(html).toContain('This site can’t be reached');
        expect(html).toContain('<strong>crm.example.com</strong> refused to connect.');
        expect(html).toContain('Checking the connection');
        expect(html).toContain('Checking the proxy and the firewall');
        expect(html).toContain('ERR_CONNECTION_REFUSED');
        expect(html).toContain('Details');
        expect(html).toContain('Reload');
        expect(html.toLowerCase()).not.toContain('netbounce');
      }

      expect(fetchMock).toHaveBeenCalledTimes(3);
      const [calledUrl, calledInit] = fetchMock.mock.calls[0];
      expect(calledUrl).toBe('https://control-center.supabase.co/rest/v1/rpc/get_edge_access_status');
      expect(calledInit?.method).toBe('POST');
      expect(calledInit?.cache).toBe('no-store');
      expect(calledInit?.headers).toEqual({
        apikey: 'anon_key_123',
        Authorization: 'Bearer anon_key_123',
        'Content-Type': 'application/json',
      });
      expect(calledInit?.body).toBe(JSON.stringify({ target_hostname: 'crm.example.com' }));
      expect(calledInit?.signal).toBeInstanceOf(AbortSignal);
    });

    it('allows normal employees without gateway secret when access_status is ON', async () => {
      globalThis.fetch = vi.fn(async () =>
        new Response(
          JSON.stringify([{ registration_status: 'ACTIVE', access_status: 'ON' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      ) as unknown as typeof fetch;

      const res = await middleware(new Request('https://netbounce-placement-crm.vercel.app/auth'));
      expect(res.status).toBe(200);
      expect(res.headers.get('x-middleware-next')).toBe('1');
    });

    it('fails open when domain is unregistered or non-ACTIVE', async () => {
      for (const payload of [[], [{ registration_status: 'PENDING', access_status: 'OFF' }]]) {
        globalThis.fetch = vi.fn(async () =>
          new Response(JSON.stringify(payload), { status: 200 })
        ) as unknown as typeof fetch;

        const res = await middleware(new Request('https://preview-branch.vercel.app/'));
        expect(res.status).toBe(200);
        expect(res.headers.get('x-middleware-next')).toBe('1');
      }
    });

    it('fails open when Control Center Supabase RPC errors or times out', async () => {
      globalThis.fetch = vi.fn(async () => {
        throw new Error('Network timeout');
      }) as unknown as typeof fetch;

      const errRes = await middleware(new Request('https://netbounce-placement-crm.vercel.app/auth'));
      expect(errRes.status).toBe(200);
      expect(errRes.headers.get('x-middleware-next')).toBe('1');

      globalThis.fetch = vi.fn(async () =>
        new Response('Server error', { status: 500 })
      ) as unknown as typeof fetch;

      const badStatusRes = await middleware(new Request('https://netbounce-placement-crm.vercel.app/'));
      expect(badStatusRes.status).toBe(200);
      expect(badStatusRes.headers.get('x-middleware-next')).toBe('1');
    });
  });
});
