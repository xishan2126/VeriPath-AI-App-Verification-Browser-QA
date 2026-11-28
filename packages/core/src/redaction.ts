import { compileSafeRegex } from './regex.js';

export const REDACTED_MARKER = '[REDACTED]';

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-access-token',
  'x-csrf-token',
]);

const BUILTIN_SECRET_PATTERNS: RegExp[] = [
  // Authorization headers & bearer/basic tokens
  /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/gi,
  // JWTs (header.payload.signature)
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  // Common API keys & tokens
  /\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{12,}\b/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bglpat-[A-Za-z0-9_-]{16,}\b/g,
  /\bAIza[0-9A-Za-z_-]{25,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
  // Key-value pairs in logs/JSON/URLs for password, secret, token, cookie, authorization
  /((?:password|passwd|pwd|secret|token|access_token|refresh_token|api_key|apikey|cookie|authorization)["']?\s*[:=]\s*["']?)([^"'\s,;}\]&]{3,})/gi,
  // Sensitive query parameters
  /([?&](?:token|access_token|refresh_token|password|passwd|secret|api_key|apikey|auth|jwt|session|code)=)([^&\s#]+)/gi,
];

export interface RedactionOptions {
  customPatterns?: string[];
  extraSecrets?: string[];
}

export function redactText(input: string, options: RedactionOptions = {}): string {
  if (!input) {
    return input;
  }

  let output = input;

  // Redact explicit runtime secrets first (longest first to avoid partial leaks)
  if (options.extraSecrets && options.extraSecrets.length > 0) {
    const sorted = [...options.extraSecrets]
      .filter((s) => typeof s === 'string' && s.length >= 3)
      .sort((a, b) => b.length - a.length);
    for (const secret of sorted) {
      output = output.split(secret).join(REDACTED_MARKER);
    }
  }

  // Built-in token / header / key-value patterns
  for (let i = 0; i < BUILTIN_SECRET_PATTERNS.length; i++) {
    const pattern = BUILTIN_SECRET_PATTERNS[i];
    if (!pattern) continue;
    if (i === 0) {
      output = output.replace(pattern, `$1 ${REDACTED_MARKER}`);
    } else if (i >= 9) {
      output = output.replace(pattern, `$1${REDACTED_MARKER}`);
    } else {
      output = output.replace(pattern, REDACTED_MARKER);
    }
  }

  // User-configured redaction regex patterns
  if (options.customPatterns) {
    for (const rawPattern of options.customPatterns) {
      const regex = compileSafeRegex(rawPattern, 'g');
      output = output.replace(regex, REDACTED_MARKER);
    }
  }

  return output;
}

export function redactHeaders(
  headers: Record<string, string | string[] | undefined>,
  options: RedactionOptions = {},
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    const normalizedKey = key.toLowerCase();
    if (SENSITIVE_HEADER_NAMES.has(normalizedKey)) {
      result[key] = REDACTED_MARKER;
    } else {
      const str = Array.isArray(value) ? value.join(', ') : value;
      result[key] = redactText(str, options);
    }
  }
  return result;
}

const ENV_VAR_PATTERN = /\$\{([A-Z0-9_]+)\}/g;

export function extractEnvVarNames(text: string): string[] {
  const names = new Set<string>();
  for (const match of text.matchAll(ENV_VAR_PATTERN)) {
    const name = match[1];
    if (name) {
      names.add(name);
    }
  }
  return Array.from(names);
}

export function resolveRuntimeEnvString(
  template: string,
  env: Record<string, string | undefined> = process.env,
): { resolved: string; secrets: string[]; missingVars: string[] } {
  const secrets: string[] = [];
  const missingVars: string[] = [];

  const resolved = template.replace(ENV_VAR_PATTERN, (_full, varName: string) => {
    const value = env[varName];
    if (value === undefined) {
      missingVars.push(varName);
      return '';
    }
    if (value.length > 0) {
      secrets.push(value);
    }
    return value;
  });

  return { resolved, secrets, missingVars };
}
