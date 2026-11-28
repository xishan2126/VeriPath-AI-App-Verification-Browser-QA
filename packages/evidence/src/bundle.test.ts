import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { VerificationReport } from '@veripath/core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildManifestAndWrite,
  ensureRunDirectories,
  resolveRunDirectory,
  verifyReportBundle,
  writeJsonArtifact,
  writeLatestPointer,
} from './bundle.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('evidence bundle & manifest verification', () => {
  it('writes manifest hashes, verifies intact bundle, and catches tampering', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veripath-ev-'));
    tempDirs.push(root);
    const runsDir = path.join(root, '.veripath', 'runs');

    const { runDir } = ensureRunDirectories(runsDir, '20261128T080000Z-aaaa');
    const report: VerificationReport = {
      schemaVersion: 1,
      veripathVersion: '0.1.0',
      runId: '20261128T080000Z-aaaa',
      startedAt: '2026-11-28T08:00:00Z',
      endedAt: '2026-11-28T08:00:01Z',
      durationMs: 1000,
      projectName: 'test',
      targetOrigin: 'http://127.0.0.1:3000',
      baseUrl: 'http://127.0.0.1:3000',
      allowedOrigins: ['http://127.0.0.1:3000'],
      configHash: '1234',
      git: { commit: null, branch: null, dirty: null },
      browser: { name: 'chromium', version: '159.0' },
      overallStatus: 'PASS',
      assuranceNote: 'note',
      redaction: { applied: true, warnings: [] },
      summary: {
        total: 0,
        passed: 0,
        failed: 0,
        skipped: 0,
        blocked: 0,
        notConfigured: 0,
        requiredFailedOrBlocked: 0,
      },
      journeys: [],
    };

    const reportPath = writeJsonArtifact(runDir, 'report.json', report);
    buildManifestAndWrite(runDir, report);
    writeLatestPointer(runsDir, report.runId);

    const verified = verifyReportBundle(path.relative(root, reportPath), root);
    expect(verified.valid).toBe(true);
    expect(verified.checkedArtifacts).toBe(1);

    // Tamper with report.json after manifest creation
    fs.appendFileSync(reportPath, ' ');
    const tampered = verifyReportBundle(path.relative(root, reportPath), root);
    expect(tampered.valid).toBe(false);
    expect(tampered.errors.some((e) => e.includes('Hash mismatch'))).toBe(true);
  });

  it('resolves latest gracefully even if pointer targets a deleted run', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veripath-ptr-'));
    tempDirs.push(root);
    const runsDir = path.join(root, '.veripath', 'runs');

    const r1 = ensureRunDirectories(runsDir, '20261128T080000Z-0001');
    writeJsonArtifact(r1.runDir, 'report.json', {
      schemaVersion: 1,
      runId: '20261128T080000Z-0001',
      journeys: [],
    });
    writeLatestPointer(runsDir, '20261128T090000Z-deleted');

    const resolved = resolveRunDirectory(runsDir, 'latest');
    expect(resolved?.runId).toBe('20261128T080000Z-0001');
  });
});
