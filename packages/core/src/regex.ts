const MAX_REGEX_LENGTH = 256;

// Detect common catastrophic backtracking constructs such as nested quantifiers: (a+)+, (.*)*, ([a-z]+)*
const NESTED_QUANTIFIER_PATTERNS = [
  /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\s*[+*{]/,
  /\((?:[^()\\]|\\.)*\{[0-9,]+\}(?:[^()\\]|\\.)*\)\s*[+*{]/,
  /\\[1-9]/, // backreferences
  /\(\?<[!=]/, // lookbehinds
];

export interface SafeRegexResult {
  valid: boolean;
  regex?: RegExp;
  error?: string;
}

export function validateSafeRegexPattern(pattern: string): SafeRegexResult {
  if (typeof pattern !== 'string' || pattern.length === 0) {
    return { valid: false, error: 'Regex pattern must be a non-empty string' };
  }
  if (pattern.length > MAX_REGEX_LENGTH) {
    return {
      valid: false,
      error: `Regex pattern exceeds maximum length of ${MAX_REGEX_LENGTH} characters`,
    };
  }

  let flags = '';
  let source = pattern;

  // Support PCRE-style (?i) prefix as documented in config examples
  if (source.startsWith('(?i)')) {
    flags = 'i';
    source = source.slice(4);
  }

  if (source.length === 0) {
    return { valid: false, error: 'Regex pattern cannot be empty after flags' };
  }

  for (const unsafe of NESTED_QUANTIFIER_PATTERNS) {
    if (unsafe.test(source)) {
      return {
        valid: false,
        error: `Potentially unsafe regex rejected (nested quantifier, backreference, or lookbehind): ${pattern}`,
      };
    }
  }

  try {
    const regex = new RegExp(source, flags);
    return { valid: true, regex };
  } catch (err) {
    return {
      valid: false,
      error: `Invalid regex "${pattern}": ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function compileSafeRegex(pattern: string, extraFlags = ''): RegExp {
  const result = validateSafeRegexPattern(pattern);
  if (!result.valid || !result.regex) {
    throw new Error(result.error ?? `Invalid regex pattern: ${pattern}`);
  }
  const mergedFlags = Array.from(
    new Set([...result.regex.flags.split(''), ...extraFlags.split('')]),
  ).join('');
  return new RegExp(result.regex.source, mergedFlags);
}
