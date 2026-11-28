import type { VerificationReport } from '@veripath/core';
import { escapeMarkdownCell } from './escape.js';

function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

export function renderMarkdownReport(report: VerificationReport): string {
  const lines: string[] = [];
  const gitCommit = report.git.commit ?? 'unknown';
  const gitBranch = report.git.branch ?? 'unknown';
  const gitDirty =
    report.git.dirty === null ? 'unknown' : report.git.dirty ? 'dirty worktree' : 'clean';

  lines.push(`# VeriPath Verification Report — ${report.projectName}`);
  lines.push('');
  lines.push(`- **Overall Status:** \`${report.overallStatus}\``);
  lines.push(`- **Run ID:** \`${report.runId}\``);
  lines.push(`- **Target:** \`${report.targetOrigin}\``);
  lines.push(`- **Git:** \`${gitCommit}\` (${gitBranch}, ${gitDirty})`);
  lines.push(`- **Config Hash:** \`${report.configHash}\``);
  lines.push(`- **Browser:** ${report.browser.name} ${report.browser.version}`);
  lines.push(`- **Duration:** ${formatDuration(report.durationMs)}`);
  lines.push('');
  lines.push(
    `**Summary:** ${report.summary.total} total | ${report.summary.passed} passed | ${report.summary.failed} failed | ${report.summary.blocked} blocked | ${report.summary.skipped} skipped | ${report.summary.notConfigured} not configured`,
  );
  lines.push('');
  lines.push(`> ${report.assuranceNote}`);
  lines.push('');
  lines.push('| Journey | Status | Duration | Viewport | Notes |');
  lines.push('|---|---|---|---|---|');

  for (const j of report.journeys) {
    const note = j.failure
      ? `Step ${j.failure.stepIndex}: ${j.failure.observed}`
      : (j.statusReason ?? '');
    lines.push(
      `| \`${escapeMarkdownCell(j.id)}\` (${escapeMarkdownCell(j.title)}) | \`${j.status}\` | ${formatDuration(j.durationMs)} | ${escapeMarkdownCell(j.viewportName)} | ${escapeMarkdownCell(note)} |`,
    );
  }

  const failingJourneys = report.journeys.filter((j) => j.failure);
  if (failingJourneys.length > 0) {
    lines.push('');
    lines.push('## Failure Evidence');
    for (const j of failingJourneys) {
      if (!j.failure) continue;
      lines.push('');
      lines.push(`### \`${j.id}\` — step ${j.failure.stepIndex} (${j.failure.action})`);
      lines.push(`- **Expected:** ${j.failure.expected}`);
      lines.push(`- **Observed:** ${j.failure.observed}`);
      lines.push(`- **Reproduce:** ${j.failure.reproduce.join('; ')}`);
      const artifactList = [
        j.artifacts.screenshotPath,
        j.artifacts.tracePath,
        j.artifacts.consolePath,
        j.artifacts.networkPath,
      ].filter(Boolean);
      if (artifactList.length > 0) {
        lines.push(`- **Evidence files:** ${artifactList.map((a) => `\`${a}\``).join(', ')}`);
      }
    }
  }

  return `${lines.join('\n')}\n`;
}
