import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';

// Mock the Supabase server client
const mockExchangeCodeForSession = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() =>
    Promise.resolve({
      auth: {
        exchangeCodeForSession: mockExchangeCodeForSession,
      },
    })
  ),
}));

// Mock next/headers cookies
const mockCookieGet = vi.fn();
vi.mock('next/headers', () => ({
  cookies: vi.fn(() =>
    Promise.resolve({
      get: mockCookieGet,
    })
  ),
}));

describe('Auth Callback Route Handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exchanges code for session and redirects to localized home page', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
    mockCookieGet.mockReturnValue({ value: 'en' });

    const request = new Request('http://localhost:3000/auth/callback?code=test-code');
    const response = await GET(request);

    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('test-code');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/en/');
  });

  it('redirects to localized home page with custom next path', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
    mockCookieGet.mockReturnValue({ value: 'id' });

    const request = new Request('http://localhost:3000/auth/callback?code=test-code&next=/dashboard');
    const response = await GET(request);

    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('test-code');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/id/dashboard');
  });

  it('redirects to login with auth_failed when exchange fails', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ data: {}, error: new Error('Exchange failed') });
    mockCookieGet.mockReturnValue({ value: 'en' });

    const request = new Request('http://localhost:3000/auth/callback?code=test-code');
    const response = await GET(request);

    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('test-code');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/en/login?error=auth_failed');
  });

  it('redirects to login with auth_failed when code is missing', async () => {
    mockCookieGet.mockReturnValue({ value: 'en' });

    const request = new Request('http://localhost:3000/auth/callback');
    const response = await GET(request);

    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/en/login?error=auth_failed');
  });

  describe('sign-in popup and return path', () => {
    const cookiesByName = (values: Record<string, string>) => mockCookieGet.mockImplementation((name: string) => (name in values ? { value: values[name] } : undefined));

    it('answers a page that tells the opener over the channel and closes itself when the popup flow succeeds', async () => {
      mockExchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
      cookiesByName({ NEXT_LOCALE: 'en', fg_auth_mode: 'popup' });

      const response = await GET(new Request('http://localhost:3000/auth/callback?code=test-code'));

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/html');
      expect(response.headers.get('cache-control')).toBe('no-store');
      const html = await response.text();
      expect(html).toContain('BroadcastChannel("festgrid-auth")');
      expect(html).toContain('{status:"ok"}');
      expect(html).toContain('window.close()');
      expect(response.headers.get('set-cookie')).toContain('fg_auth_mode=;');
    });

    it('reports an error to the opener (and does not redirect) when the popup exchange fails', async () => {
      mockExchangeCodeForSession.mockResolvedValue({ data: {}, error: new Error('Exchange failed') });
      cookiesByName({ NEXT_LOCALE: 'en', fg_auth_mode: 'popup' });

      const response = await GET(new Request('http://localhost:3000/auth/callback?code=test-code'));

      expect(response.status).toBe(200);
      expect(await response.text()).toContain('{status:"error"}');
    });

    it('returns to the stored same-site path after the redirect flow', async () => {
      mockExchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
      cookiesByName({ NEXT_LOCALE: 'id', fg_auth_next: encodeURIComponent('/favorites?x=1') });

      const response = await GET(new Request('http://localhost:3000/auth/callback?code=test-code'));

      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe('http://localhost:3000/id/favorites?x=1');
    });

    it.each(['//evil.example/x', 'https://evil.example', '\\evil', 'relative'])('ignores an unsafe return path %s', async (unsafe) => {
      mockExchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
      cookiesByName({ NEXT_LOCALE: 'en', fg_auth_next: encodeURIComponent(unsafe) });

      const response = await GET(new Request('http://localhost:3000/auth/callback?code=test-code'));

      expect(response.headers.get('location')).toBe('http://localhost:3000/en/');
    });
  });
});
