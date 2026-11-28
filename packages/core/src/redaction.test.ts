import { describe, expect, it } from 'vitest';
import {
  REDACTED_MARKER,
  redactHeaders,
  redactText,
  resolveRuntimeEnvString,
} from './redaction.js';

describe('redaction', () => {
  it('redacts bearer tokens, JWTs, API keys, passwords, and query tokens', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const input = [
      'Authorization: Bearer super-secret-bearer-token',
      `jwt=${jwt}`,
      'apiKey=sk_test_51MockSecretKey123456',
      'ghp_1234567890abcdefghij123456',
      'password="MySecretPassword123!"',
      'https://127.0.0.1:3000/auth?access_token=tok_secret_abc&ok=1',
    ].join('\n');

    const redacted = redactText(input);
    expect(redacted).not.toContain('super-secret-bearer-token');
    expect(redacted).not.toContain('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c');
    expect(redacted).not.toContain('sk_test_51MockSecretKey123456');
    expect(redacted).not.toContain('ghp_1234567890abcdefghij123456');
    expect(redacted).not.toContain('MySecretPassword123!');
    expect(redacted).not.toContain('tok_secret_abc');
    expect(redacted).toContain('ok=1');
    expect(redacted).toContain(REDACTED_MARKER);
  });

  it('redacts explicit runtime env secrets and sensitive headers', () => {
    const template = '$' + '{TEST_USER_PWD}';
    const envRes = resolveRuntimeEnvString(template, {
      TEST_USER_PWD: 'CustomRuntimeSecret!99',
    });
    expect(envRes.resolved).toBe('CustomRuntimeSecret!99');
    expect(envRes.secrets).toContain('CustomRuntimeSecret!99');

    const text = redactText('Failed login with CustomRuntimeSecret!99', {
      extraSecrets: envRes.secrets,
    });
    expect(text).toBe(`Failed login with ${REDACTED_MARKER}`);

    const headers = redactHeaders({
      Authorization: 'Bearer abc',
      Cookie: 'sid=123',
      'Set-Cookie': 'sid=123; HttpOnly',
      'Content-Type': 'application/json',
    });
    expect(headers.Authorization).toBe(REDACTED_MARKER);
    expect(headers.Cookie).toBe(REDACTED_MARKER);
    expect(headers['Set-Cookie']).toBe(REDACTED_MARKER);
    expect(headers['Content-Type']).toBe('application/json');
  });
});
