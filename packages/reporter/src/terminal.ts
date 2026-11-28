import type { VerificationReport } from '@veripath/core';

function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

export function renderTerminalReport(
  report: VerificationReport,
  reportDirRelative?: string,
): string {
  const lines: string[] = [];
  const gitCommit = report.git.commit ?? 'unknown';
  const gitDirty =
    report.git.dirty === null ? 'unknown' : report.git.dirty ? 'dirty worktree' : 'clean';

  lines.push('VeriPath — Verification Report');
  lines.push(`Target: ${report.targetOrigin}`);
  lines.push(`Git: ${gitCommit} (${gitDirty})`);
  lines.push(`Run: ${report.startedAt} (${report.runId})`);
  lines.push('');
  lines.push(
    `Journeys: ${report.summary.total} total | ${report.summary.passed} passed | ${report.summary.failed} failed | ${report.summary.blocked} blocked | ${report.summary.skipped} skipped | ${report.summary.notConfigured} not configured`,
  );
  lines.push(`Browser: ${report.browser.name} ${report.browser.version}`);
  lines.push(`Overall: ${report.overallStatus}`);
  lines.push('');

  for (const j of report.journeys) {
    const paddedStatus = j.status.padEnd(14, ' ');
    const paddedId = j.id.padEnd(24, ' ');
    lines.push(`${paddedStatus} ${paddedId} ${formatDuration(j.durationMs)}`);
  }

  for (const j of report.journeys) {
    if (!j.failure) continue;
    lines.push('');
    lines.push(`Failure: ${j.id} / step ${j.failure.stepIndex}`);
    lines.push(`  Expected: ${j.failure.expected}`);
    lines.push(`  Observed: ${j.failure.observed}`);
    const ev = [
      j.artifacts.screenshotPath,
      j.artifacts.tracePath,
      j.artifacts.consolePath,
      j.artifacts.networkPath,
    ].filter(Boolean);
    if (ev.length > 0) {
      lines.push(`  Evidence: ${ev.join(', ')}`);
    }
    if (j.failure.reproduce.length > 0) {
      lines.push(`  Reproduce: ${j.failure.reproduce.join('; ')}`);
    }
  }

  if (reportDirRelative) {
    lines.push('');
    lines.push(`Report: ${reportDirRelative}/index.html`);
  }

  return `${lines.join('\n')}\n`;
}
