import { describe, expect, it } from 'vitest';
import {
  isLocalOrigin,
  isOriginAllowed,
  OriginPolicyError,
  resolveTargetUrl,
  sanitizeUrlForReport,
} from './url-policy.js';

describe('url-policy', () => {
  it('identifies local origins correctly', () => {
    expect(isLocalOrigin('http://127.0.0.1:3000')).toBe(true);
    expect(isLocalOrigin('http://localhost:5173')).toBe(true);
    expect(isLocalOrigin('http://[::1]:3000')).toBe(true);
    expect(isLocalOrigin('https://example.com')).toBe(false);
  });

  it('resolves relative paths against baseUrl within allowed origins', () => {
    const url = resolveTargetUrl('/projects/new', 'http://127.0.0.1:3000', [
      'http://127.0.0.1:3000',
    ]);
    expect(url).toBe('http://127.0.0.1:3000/projects/new');
  });

  it('blocks off-origin navigation and dangerous protocols', () => {
    expect(() =>
      resolveTargetUrl('https://evil.example.com/phish', 'http://127.0.0.1:3000', [
        'http://127.0.0.1:3000',
      ]),
    ).toThrow(OriginPolicyError);

    expect(() =>
      resolveTargetUrl('javascript:alert(1)', 'http://127.0.0.1:3000', ['http://127.0.0.1:3000']),
    ).toThrow(OriginPolicyError);

    expect(() =>
      resolveTargetUrl('file:///etc/passwd', 'http://127.0.0.1:3000', ['http://127.0.0.1:3000']),
    ).toThrow(OriginPolicyError);
  });

  it('checks origin allowlist strictly including port', () => {
    expect(isOriginAllowed('http://127.0.0.1:3000/a', ['http://127.0.0.1:3000'])).toBe(true);
    expect(isOriginAllowed('http://127.0.0.1:4000/a', ['http://127.0.0.1:3000'])).toBe(false);
  });

  it('sanitizes sensitive query parameters in reported URLs', () => {
    const sanitized = sanitizeUrlForReport(
      'http://127.0.0.1:3000/callback?token=secret123&page=2&code=oauth999',
    );
    expect(sanitized).not.toContain('secret123');
    expect(sanitized).not.toContain('oauth999');
    expect(sanitized).toContain('page=2');
  });
});
