import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import middleware from '../../middleware';

describe('Origin Anti-Bypass Middleware', () => {
  const originalEnforce = process.env.NETBOUNCE_GATEWAY_ENFORCE;
  const originalSecret = process.env.NETBOUNCE_GATEWAY_SECRET;

  beforeEach(() => {
    delete process.env.NETBOUNCE_GATEWAY_ENFORCE;
    delete process.env.NETBOUNCE_GATEWAY_SECRET;
  });

  afterEach(() => {
    if (originalEnforce === undefined) {
      delete process.env.NETBOUNCE_GATEWAY_ENFORCE;
    } else {
      process.env.NETBOUNCE_GATEWAY_ENFORCE = originalEnforce;
    }
    if (originalSecret === undefined) {
      delete process.env.NETBOUNCE_GATEWAY_SECRET;
    } else {
      process.env.NETBOUNCE_GATEWAY_SECRET = originalSecret;
    }
  });

  it('passes through all requests unchanged when NETBOUNCE_GATEWAY_ENFORCE is unset', async () => {
    process.env.NETBOUNCE_GATEWAY_SECRET = 'super-secret-value';
    const res = await middleware(new Request('https://netbounce-placement-crm.vercel.app/auth'));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('passes through when NETBOUNCE_GATEWAY_ENFORCE is "false"', async () => {
    process.env.NETBOUNCE_GATEWAY_ENFORCE = 'false';
    process.env.NETBOUNCE_GATEWAY_SECRET = 'super-secret-value';
    const res = await middleware(new Request('https://netbounce-placement-crm.vercel.app/'));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('passes through when NETBOUNCE_GATEWAY_ENFORCE is "true" but secret is empty', async () => {
    process.env.NETBOUNCE_GATEWAY_ENFORCE = 'true';
    process.env.NETBOUNCE_GATEWAY_SECRET = '';
    const res = await middleware(new Request('https://netbounce-placement-crm.vercel.app/'));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('blocks "/", "/auth", and "/api/*" with neutral 403 when enforced and header is missing', async () => {
    process.env.NETBOUNCE_GATEWAY_ENFORCE = 'true';
    process.env.NETBOUNCE_GATEWAY_SECRET = 'gw_secret_12345';

    for (const path of ['/', '/auth', '/api/health', '/dashboard']) {
      const res = await middleware(new Request(`https://netbounce-placement-crm.vercel.app${path}`));
      expect(res.status).toBe(403);
      const body = await res.text();
      expect(body).toBe('Forbidden');
      expect(body.toLowerCase()).not.toContain('netbounce');
      expect(res.headers.get('x-middleware-next')).toBeNull();
    }
  });

  it('blocks requests with wrong secret when enforced', async () => {
    process.env.NETBOUNCE_GATEWAY_ENFORCE = 'true';
    process.env.NETBOUNCE_GATEWAY_SECRET = 'gw_secret_12345';

    for (const badSecret of ['gw_secret_12346', 'gw_secret_1234', 'gw_secret_12345_extra', '']) {
      const res = await middleware(
        new Request('https://netbounce-placement-crm.vercel.app/auth', {
          headers: { 'x-netbounce-gateway-secret': badSecret },
        })
      );
      expect(res.status).toBe(403);
    }
  });

  it('allows requests through when header matches NETBOUNCE_GATEWAY_SECRET (preserving x-forwarded-host and cookies)', async () => {
    process.env.NETBOUNCE_GATEWAY_ENFORCE = 'true';
    process.env.NETBOUNCE_GATEWAY_SECRET = 'gw_secret_12345';

    const res = await middleware(
      new Request('https://netbounce-placement-crm.vercel.app/auth', {
        headers: {
          'X-NetBounce-Gateway-Secret': 'gw_secret_12345',
          'x-forwarded-host': 'test-crm.netbounceplacement.com',
          cookie: 'sidebar:state=true',
        },
      })
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });
});
