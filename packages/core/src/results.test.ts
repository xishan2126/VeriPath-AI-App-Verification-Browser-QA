import { describe, expect, it } from 'vitest';
import { compareRuns } from './compare.js';
import { aggregateRunSummary, determineOverallStatus } from './results.js';
import type { JourneyResult, VerificationReport } from './types.js';

function makeJourney(id: string, status: JourneyResult['status'], required = true): JourneyResult {
  return {
    id,
    title: id,
    tags: [],
    required,
    status,
    viewportName: 'desktop',
    viewport: { width: 1440, height: 900 },
    durationMs: 100,
    startedAt: '2026-11-28T08:00:00Z',
    endedAt: '2026-11-28T08:00:01Z',
    configuredStepCount: 1,
    steps: [],
    consoleErrors: [],
    consoleWarnings: [],
    networkFailures: [],
    accessibilityViolations: [],
    artifacts: {},
  };
}

function makeReport(
  runId: string,
  targetOrigin: string,
  journeys: JourneyResult[],
): VerificationReport {
  return {
    schemaVersion: 1,
    veripathVersion: '0.1.0',
    runId,
    startedAt: '2026-11-28T08:00:00Z',
    endedAt: '2026-11-28T08:00:05Z',
    durationMs: 5000,
    projectName: 'demo',
    targetOrigin,
    baseUrl: targetOrigin,
    allowedOrigins: [targetOrigin],
    configHash: 'abc123',
    git: { commit: 'abc1234', branch: 'main', dirty: false },
    browser: { name: 'chromium', version: '159.0' },
    overallStatus: determineOverallStatus(journeys),
    assuranceNote: 'note',
    redaction: { applied: true, warnings: [] },
    summary: aggregateRunSummary(journeys),
    journeys,
  };
}

describe('results & comparison', () => {
  it('never counts SKIPPED or NOT_CONFIGURED as PASS', () => {
    expect(determineOverallStatus([makeJourney('a', 'SKIPPED')])).toBe('SKIPPED');
    expect(determineOverallStatus([makeJourney('a', 'NOT_CONFIGURED')])).toBe('NOT_CONFIGURED');
    expect(determineOverallStatus([makeJourney('a', 'PASS'), makeJourney('b', 'SKIPPED')])).toBe(
      'PASS',
    );
    expect(determineOverallStatus([makeJourney('a', 'PASS'), makeJourney('b', 'BLOCKED')])).toBe(
      'BLOCKED',
    );
    expect(determineOverallStatus([makeJourney('a', 'PASS'), makeJourney('b', 'FAIL')])).toBe(
      'FAIL',
    );
  });

  it('detects regressions, fixes, and target-origin mismatches', () => {
    const prev = makeReport('run-1', 'http://127.0.0.1:3000', [
      makeJourney('home', 'PASS'),
      makeJourney('login', 'FAIL'),
    ]);
    const curr = makeReport('run-2', 'http://127.0.0.1:4000', [
      makeJourney('home', 'FAIL'),
      makeJourney('login', 'PASS'),
    ]);

    const diff = compareRuns(curr, prev);
    expect(diff.sameTargetOrigin).toBe(false);
    expect(diff.warnings.length).toBeGreaterThan(0);
    expect(diff.regressions.map((r) => r.id)).toEqual(['home']);
    expect(diff.fixes.map((f) => f.id)).toEqual(['login']);
  });
});
