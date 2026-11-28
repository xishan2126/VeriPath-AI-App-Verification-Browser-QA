const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const DISALLOWED_PROTOCOLS = new Set([
  'javascript:',
  'data:',
  'file:',
  'vbscript:',
  'blob:',
  'about:',
]);
const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'access_token',
  'refresh_token',
  'id_token',
  'auth',
  'authorization',
  'key',
  'api_key',
  'apikey',
  'secret',
  'password',
  'passwd',
  'pwd',
  'session',
  'sid',
  'jwt',
  'sig',
  'signature',
  'code',
]);

export class OriginPolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OriginPolicyError';
  }
}

export function isLocalHostname(hostname: string): boolean {
  return LOCAL_HOSTNAMES.has(hostname.toLowerCase());
}

export function isLocalOrigin(originOrUrl: string): boolean {
  try {
    const parsed = new URL(originOrUrl);
    return isLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

export function normalizeOrigin(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new OriginPolicyError(`Invalid URL: ${rawUrl}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new OriginPolicyError(`Unsupported URL protocol "${parsed.protocol}" in ${rawUrl}`);
  }
  return parsed.origin;
}

export function normalizeBaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new OriginPolicyError(`Unsupported baseUrl protocol: ${parsed.protocol}`);
  }
  // Remove trailing slash on root-only or non-root paths cleanly while preserving origin
  const cleanPath =
    parsed.pathname.endsWith('/') && parsed.pathname.length > 1
      ? parsed.pathname.slice(0, -1)
      : parsed.pathname === '/'
        ? ''
        : parsed.pathname;
  return `${parsed.origin}${cleanPath}`;
}

export function buildAllowedOrigins(baseUrl: string, configuredOrigins?: string[]): string[] {
  const set = new Set<string>([normalizeOrigin(baseUrl)]);
  if (configuredOrigins) {
    for (const origin of configuredOrigins) {
      set.add(normalizeOrigin(origin));
    }
  }
  return Array.from(set);
}

export function isOriginAllowed(rawUrl: string, allowedOrigins: string[]): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return allowedOrigins.includes(parsed.origin);
  } catch {
    return false;
  }
}

export function resolveTargetUrl(
  target: string,
  baseUrl: string,
  allowedOrigins: string[],
): string {
  const trimmed = target.trim();
  if (!trimmed) {
    throw new OriginPolicyError('Navigation target cannot be empty');
  }

  const lower = trimmed.toLowerCase();
  for (const proto of DISALLOWED_PROTOCOLS) {
    if (lower.startsWith(proto)) {
      throw new OriginPolicyError(`Disallowed protocol in navigation target: ${trimmed}`);
    }
  }

  let resolved: URL;
  try {
    resolved = new URL(trimmed, baseUrl);
  } catch {
    throw new OriginPolicyError(`Invalid navigation target: ${trimmed}`);
  }

  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    throw new OriginPolicyError(`Unsupported protocol "${resolved.protocol}" in ${trimmed}`);
  }

  if (!allowedOrigins.includes(resolved.origin)) {
    throw new OriginPolicyError(
      `Navigation to origin "${resolved.origin}" is blocked (allowed: ${allowedOrigins.join(', ')})`,
    );
  }

  return resolved.toString();
}

export function validateTargetAuthorization(
  allowedOrigins: string[],
  allowRemoteTarget: boolean,
  authorizedTargetAcknowledgement: boolean,
): void {
  const remoteOrigins = allowedOrigins.filter((origin) => !isLocalOrigin(origin));
  if (remoteOrigins.length > 0 && (!allowRemoteTarget || !authorizedTargetAcknowledgement)) {
    throw new OriginPolicyError(
      `Remote target origin(s) [${remoteOrigins.join(', ')}] require both project.allowRemoteTarget=true and project.authorizedTargetAcknowledgement=true in config.`,
    );
  }
}

export function sanitizeUrlForReport(rawUrl: string, stripAllQuery = false): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.username = '';
    parsed.password = '';
    if (stripAllQuery) {
      parsed.search = '';
      parsed.hash = '';
      return parsed.toString();
    }
    const keys = Array.from(parsed.searchParams.keys());
    for (const key of keys) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl.replace(
      /([?&](?:token|access_token|password|secret|auth|key|code|jwt)=)[^&\s]+/gi,
      '$1[REDACTED]',
    );
  }
}
