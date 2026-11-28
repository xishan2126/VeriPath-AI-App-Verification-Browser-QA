import type { JourneyResult, ResultStatus, VerificationReport } from '@veripath/core';
import { escapeHtml } from './escape.js';

function statusBadgeClass(status: ResultStatus): string {
  switch (status) {
    case 'PASS':
      return 'badge-pass';
    case 'FAIL':
      return 'badge-fail';
    case 'BLOCKED':
      return 'badge-blocked';
    case 'SKIPPED':
      return 'badge-skipped';
    case 'NOT_CONFIGURED':
      return 'badge-not-configured';
  }
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function renderJourneyCard(j: JourneyResult): string {
  const stepsRows = j.steps
    .map(
      (s) => `
      <tr>
        <td>${s.index}</td>
        <td><code>${escapeHtml(s.action)}</code></td>
        <td>${escapeHtml(s.description)}</td>
        <td><span class="badge ${statusBadgeClass(s.status)}">${escapeHtml(s.status)}</span></td>
        <td>${formatDuration(s.durationMs)}</td>
        <td>${s.errorMessage ? `<span class="error-msg">${escapeHtml(s.errorMessage)}</span>` : '—'}</td>
      </tr>`,
    )
    .join('');

  const failureBlock = j.failure
    ? `
    <div class="failure-box">
      <h4>Failure Evidence (Step ${j.failure.stepIndex}: ${escapeHtml(j.failure.action)})</h4>
      <p><strong>Expected:</strong> ${escapeHtml(j.failure.expected)}</p>
      <p><strong>Observed:</strong> ${escapeHtml(j.failure.observed)}</p>
      <p><strong>Reproduce:</strong> ${escapeHtml(j.failure.reproduce.join('; '))}</p>
      ${
        j.failure.screenshotPath
          ? `<div class="screenshot-wrap"><a href="${escapeHtml(j.failure.screenshotPath)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(j.failure.screenshotPath)}" alt="Failure screenshot for ${escapeHtml(j.id)}" /></a></div>`
          : ''
      }
      <div class="artifact-links">
        ${j.artifacts.tracePath ? `<a href="${escapeHtml(j.artifacts.tracePath)}">trace.zip</a>` : ''}
        ${j.artifacts.consolePath ? `<a href="${escapeHtml(j.artifacts.consolePath)}">console.json</a>` : ''}
        ${j.artifacts.networkPath ? `<a href="${escapeHtml(j.artifacts.networkPath)}">network.json</a>` : ''}
        ${j.artifacts.stepsPath ? `<a href="${escapeHtml(j.artifacts.stepsPath)}">steps.json</a>` : ''}
      </div>
    </div>`
    : '';

  const consoleBlock =
    j.consoleErrors.length > 0
      ? `<details><summary>Console / Page Errors (${j.consoleErrors.length})</summary><ul>${j.consoleErrors
          .map(
            (e) =>
              `<li><code>[${escapeHtml(e.level)}]</code> ${escapeHtml(e.text)}${e.location ? ` <em>(${escapeHtml(e.location)})</em>` : ''}</li>`,
          )
          .join('')}</ul></details>`
      : '';

  const networkBlock =
    j.networkFailures.length > 0
      ? `<details><summary>Network Events / Errors (${j.networkFailures.length})</summary><ul>${j.networkFailures
          .map(
            (n) =>
              `<li><code>${escapeHtml(n.kind)}</code> ${escapeHtml(n.method)} ${escapeHtml(n.url)}${n.status ? ` → HTTP ${n.status}` : ''}${n.failureText ? ` (${escapeHtml(n.failureText)})` : ''}</li>`,
          )
          .join('')}</ul></details>`
      : '';

  const a11yBlock =
    j.accessibilityViolations.length > 0
      ? `<details><summary>Accessibility Baseline Findings (${j.accessibilityViolations.length})</summary><p class="muted">Automated axe-core checks cannot prove full WCAG conformance; manual review remains required.</p><ul>${j.accessibilityViolations
          .map(
            (v) =>
              `<li><strong>${escapeHtml(v.id)}</strong> (${escapeHtml(v.impact)}): ${escapeHtml(v.description)} — <a href="${escapeHtml(v.helpUrl)}" rel="noopener noreferrer">${escapeHtml(v.helpUrl)}</a></li>`,
          )
          .join('')}</ul></details>`
      : '';

  return `
  <section class="journey-card" id="journey-${escapeHtml(j.id)}">
    <div class="journey-header">
      <div>
        <h3>${escapeHtml(j.title)} <span class="muted">(${escapeHtml(j.id)})</span></h3>
        <div class="meta-line">
          Viewport: ${escapeHtml(j.viewportName)} (${j.viewport.width}×${j.viewport.height}) · Duration: ${formatDuration(j.durationMs)} · Required: ${j.required ? 'yes' : 'no'}
          ${j.statusReason ? ` · Note: ${escapeHtml(j.statusReason)}` : ''}
        </div>
      </div>
      <span class="badge ${statusBadgeClass(j.status)}">${escapeHtml(j.status)}</span>
    </div>
    ${failureBlock}
    ${
      j.steps.length > 0
        ? `<table>
      <thead><tr><th>#</th><th>Action</th><th>Description</th><th>Status</th><th>Time</th><th>Details</th></tr></thead>
      <tbody>${stepsRows}</tbody>
    </table>`
        : '<p class="muted">No steps executed.</p>'
    }
    ${consoleBlock}
    ${networkBlock}
    ${a11yBlock}
  </section>`;
}

export function renderHtmlReport(report: VerificationReport): string {
  const gitCommit = report.git.commit ?? 'unknown';
  const gitBranch = report.git.branch ?? 'unknown';
  const gitDirty = report.git.dirty === null ? 'unknown' : report.git.dirty ? 'dirty' : 'clean';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>VeriPath Report — ${escapeHtml(report.projectName)} (${escapeHtml(report.runId)})</title>
  <style>
    :root {
      --bg: #0f172a;
      --card: #1e293b;
      --border: #334155;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --pass: #16a34a;
      --fail: #dc2626;
      --blocked: #ea580c;
      --skipped: #64748b;
      --notconf: #7c3aed;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container { max-width: 1120px; margin: 0 auto; }
    header, .summary-grid, .journey-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 18px;
      margin-bottom: 18px;
    }
    .header-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    h1, h2, h3, h4 { margin: 0 0 8px 0; }
    .muted { color: var(--muted); font-size: 0.9rem; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 12px;
    }
    .stat { background: rgba(15,23,42,0.6); padding: 12px; border-radius: 8px; border: 1px solid var(--border); }
    .stat-num { font-size: 1.5rem; font-weight: 700; }
    .badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.03em;
      color: #fff;
    }
    .badge-pass { background: var(--pass); }
    .badge-fail { background: var(--fail); }
    .badge-blocked { background: var(--blocked); }
    .badge-skipped { background: var(--skipped); }
    .badge-not-configured { background: var(--notconf); }
    .journey-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; }
    .meta-line { color: var(--muted); font-size: 0.85rem; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 0.9rem; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { color: var(--muted); font-weight: 600; }
    code { background: rgba(15,23,42,0.8); padding: 2px 5px; border-radius: 4px; font-size: 0.85em; }
    .failure-box {
      background: rgba(220, 38, 38, 0.12);
      border: 1px solid rgba(220, 38, 38, 0.45);
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 12px;
    }
    .error-msg { color: #fca5a5; }
    .screenshot-wrap img {
      max-width: 100%;
      max-height: 420px;
      border: 1px solid var(--border);
      border-radius: 6px;
      margin-top: 8px;
    }
    .artifact-links { display: flex; gap: 12px; margin-top: 8px; flex-wrap: wrap; }
    a { color: #60a5fa; }
    details { margin-top: 10px; }
    summary { cursor: pointer; color: #cbd5e1; font-weight: 600; }
    .assurance {
      border-left: 3px solid #60a5fa;
      padding-left: 12px;
      margin-top: 10px;
      font-size: 0.88rem;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="header-top">
        <div>
          <h1>VeriPath Verification Report — ${escapeHtml(report.projectName)}</h1>
          <div class="meta-line">
            Run ID: <code>${escapeHtml(report.runId)}</code> · Target: <code>${escapeHtml(report.targetOrigin)}</code> · Browser: ${escapeHtml(report.browser.name)} ${escapeHtml(report.browser.version)}
          </div>
          <div class="meta-line">
            Git: <code>${escapeHtml(gitCommit)}</code> (${escapeHtml(gitBranch)}, ${escapeHtml(gitDirty)}) · Config Hash: <code>${escapeHtml(report.configHash)}</code> · Started: ${escapeHtml(report.startedAt)}
          </div>
        </div>
        <span class="badge ${statusBadgeClass(report.overallStatus)}">${escapeHtml(report.overallStatus)}</span>
      </div>
      <div class="assurance">${escapeHtml(report.assuranceNote)}</div>
    </header>

    <div class="summary-grid">
      <div class="stat"><div class="muted">Total</div><div class="stat-num">${report.summary.total}</div></div>
      <div class="stat"><div class="muted">Passed</div><div class="stat-num">${report.summary.passed}</div></div>
      <div class="stat"><div class="muted">Failed</div><div class="stat-num">${report.summary.failed}</div></div>
      <div class="stat"><div class="muted">Blocked</div><div class="stat-num">${report.summary.blocked}</div></div>
      <div class="stat"><div class="muted">Skipped</div><div class="stat-num">${report.summary.skipped}</div></div>
      <div class="stat"><div class="muted">Not Configured</div><div class="stat-num">${report.summary.notConfigured}</div></div>
    </div>

    ${report.journeys.map(renderJourneyCard).join('\n')}
  </div>
</body>
</html>
`;
}
