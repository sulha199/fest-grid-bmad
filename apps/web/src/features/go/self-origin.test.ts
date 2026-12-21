import { describe, expect, it } from 'vitest';
import { resolveGoSelfOrigin } from './self-origin';

describe('resolveGoSelfOrigin', () => {
  it('prefers the server setting', () => {
    expect(resolveGoSelfOrigin({ GO_SELF_ORIGIN: 'https://site.example', VERCEL_URL: 'x.vercel.test' })).toBe('https://site.example');
  });
  it('uses the production domain only in the production environment, then the deployment host', () => {
    expect(resolveGoSelfOrigin({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'prod.example', VERCEL_URL: 'dep.example' })).toBe('https://prod.example');
    expect(resolveGoSelfOrigin({ VERCEL_ENV: 'preview', VERCEL_PROJECT_PRODUCTION_URL: 'prod.example', VERCEL_URL: 'dep.example' })).toBe('https://dep.example');
  });
  it('falls back to localhost outside production and to null in production', () => {
    expect(resolveGoSelfOrigin({ NODE_ENV: 'development', PORT: '4000' })).toBe('http://localhost:4000');
    expect(resolveGoSelfOrigin({ NODE_ENV: 'production' })).toBeNull();
  });
  it('rejects a plain-http remote origin, credentials and garbage', () => {
    expect(resolveGoSelfOrigin({ NODE_ENV: 'production', GO_SELF_ORIGIN: 'http://evil.example' })).toBeNull();
    expect(resolveGoSelfOrigin({ NODE_ENV: 'production', GO_SELF_ORIGIN: 'https://user:pw@evil.example' })).toBeNull();
    expect(resolveGoSelfOrigin({ NODE_ENV: 'production', GO_SELF_ORIGIN: 'not a url' })).toBeNull();
  });
});
