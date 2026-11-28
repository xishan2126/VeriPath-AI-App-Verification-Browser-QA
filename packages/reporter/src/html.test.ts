import type { VerificationReport } from '@veripath/core';
import { describe, expect, it } from 'vitest';
import { renderHtmlReport } from './html.js';

describe('HTML reporter escaping', () => {
  it('escapes hostile XSS payloads in project name, console errors, and failure text', () => {
    const xssPayload = '<script>window.__xss=1</script><img src=x onerror=alert(1)>';
    const report: VerificationReport = {
      schemaVersion: 1,
      veripathVersion: '0.1.0',
      runId: 'run-xss',
      startedAt: '2026-11-28T08:00:00Z',
      endedAt: '2026-11-28T08:00:01Z',
      durationMs: 500,
      projectName: `Demo ${xssPayload}`,
      targetOrigin: 'http://127.0.0.1:3000',
      baseUrl: 'http://127.0.0.1:3000',
      allowedOrigins: ['http://127.0.0.1:3000'],
      configHash: 'abc',
      git: { commit: '1234567', branch: xssPayload, dirty: false },
      browser: { name: 'chromium', version: '159.0' },
      overallStatus: 'FAIL',
      assuranceNote: 'note',
      redaction: { applied: true, warnings: [] },
      summary: {
        total: 1,
        passed: 0,
        failed: 1,
        skipped: 0,
        blocked: 0,
        notConfigured: 0,
        requiredFailedOrBlocked: 1,
      },
      journeys: [
        {
          id: 'broken',
          title: `Broken ${xssPayload}`,
          tags: [],
          required: true,
          status: 'FAIL',
          viewportName: 'desktop',
          viewport: { width: 1440, height: 900 },
          durationMs: 200,
          startedAt: '2026-11-28T08:00:00Z',
          endedAt: '2026-11-28T08:00:01Z',
          configuredStepCount: 1,
          steps: [
            {
              index: 1,
              action: 'open',
              description: 'open /broken',
              status: 'FAIL',
              durationMs: 200,
              errorMessage: xssPayload,
            },
          ],
          consoleErrors: [
            {
              timestamp: '2026-11-28T08:00:00Z',
              level: 'error',
              text: xssPayload,
            },
          ],
          consoleWarnings: [],
          networkFailures: [],
          accessibilityViolations: [],
          failure: {
            stepIndex: 1,
            action: 'open',
            expected: 'render',
            observed: xssPayload,
            reproduce: ['open /broken'],
          },
          artifacts: {},
        },
      ],
    };

    const html = renderHtmlReport(report);
    expect(html).not.toContain('<script>window.__xss=1</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;window.__xss=1&lt;/script&gt;');
  });
});
