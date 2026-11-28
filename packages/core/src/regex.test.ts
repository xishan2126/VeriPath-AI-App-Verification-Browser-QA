import { describe, expect, it } from 'vitest';
import { compileSafeRegex, validateSafeRegexPattern } from './regex.js';

describe('regex validation', () => {
  it('supports (?i) prefix safely', () => {
    const re = compileSafeRegex('(?i)authorization', 'g');
    expect('Authorization: Bearer x'.replace(re, '[REDACTED]')).toBe('[REDACTED]: Bearer x');
  });

  it('rejects nested quantifiers and pathological patterns', () => {
    expect(validateSafeRegexPattern('(a+)+').valid).toBe(false);
    expect(validateSafeRegexPattern('([a-z]*)*').valid).toBe(false);
    expect(validateSafeRegexPattern('(a)\\1').valid).toBe(false);
    expect(validateSafeRegexPattern('(?<=foo)bar').valid).toBe(false);
  });

  it('rejects empty or overly long patterns', () => {
    expect(validateSafeRegexPattern('').valid).toBe(false);
    expect(validateSafeRegexPattern('a'.repeat(300)).valid).toBe(false);
  });
});
