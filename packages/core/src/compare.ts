import type { JourneyComparisonItem, RunComparison, VerificationReport } from './types.js';

function countHttpErrors(report: VerificationReport): number {
  return report.journeys.reduce(
    (sum, j) => sum + j.networkFailures.filter((n) => n.kind === 'http_error').length,
    0,
  );
}

function countConsoleErrors(report: VerificationReport): number {
  return report.journeys.reduce((sum, j) => sum + j.consoleErrors.length, 0);
}

export function compareRuns(
  current: VerificationReport,
  previous: VerificationReport,
): RunComparison {
  const warnings: string[] = [];
  const sameTargetOrigin = current.targetOrigin === previous.targetOrigin;
  const sameConfigHash = current.configHash === previous.configHash;

  if (!sameTargetOrigin) {
    warnings.push(
      `Target origin changed between runs (${previous.targetOrigin} -> ${current.targetOrigin}). Comparison across different targets may not be equivalent.`,
    );
  }
  if (!sameConfigHash) {
    warnings.push(
      `Config hash changed between runs (${previous.configHash} -> ${current.configHash}). Journey definitions may have changed.`,
    );
  }

  const prevMap = new Map(previous.journeys.map((j) => [j.id, j]));
  const currMap = new Map(current.journeys.map((j) => [j.id, j]));

  const regressions: JourneyComparisonItem[] = [];
  const fixes: JourneyComparisonItem[] = [];
  const unchanged: JourneyComparisonItem[] = [];
  const added: JourneyComparisonItem[] = [];
  const removed: JourneyComparisonItem[] = [];

  for (const curr of current.journeys) {
    const prev = prevMap.get(curr.id);
    if (!prev) {
      added.push({
        id: curr.id,
        title: curr.title,
        previousStatus: 'MISSING',
        currentStatus: curr.status,
        change: 'added',
        currentFailingStep: curr.failure?.stepIndex,
      });
      continue;
    }

    const isPrevPass = prev.status === 'PASS';
    const isCurrFail = curr.status === 'FAIL' || curr.status === 'BLOCKED';
    const isPrevFail = prev.status === 'FAIL' || prev.status === 'BLOCKED';
    const isCurrPass = curr.status === 'PASS';

    if (isPrevPass && isCurrFail) {
      regressions.push({
        id: curr.id,
        title: curr.title,
        previousStatus: prev.status,
        currentStatus: curr.status,
        change: 'regressed',
        previousFailingStep: prev.failure?.stepIndex,
        currentFailingStep: curr.failure?.stepIndex,
      });
    } else if (isPrevFail && isCurrPass) {
      fixes.push({
        id: curr.id,
        title: curr.title,
        previousStatus: prev.status,
        currentStatus: curr.status,
        change: 'fixed',
        previousFailingStep: prev.failure?.stepIndex,
      });
    } else {
      unchanged.push({
        id: curr.id,
        title: curr.title,
        previousStatus: prev.status,
        currentStatus: curr.status,
        change: isCurrPass ? 'unchanged_pass' : isCurrFail ? 'unchanged_fail' : 'other',
        previousFailingStep: prev.failure?.stepIndex,
        currentFailingStep: curr.failure?.stepIndex,
      });
    }
  }

  for (const prev of previous.journeys) {
    if (!currMap.has(prev.id)) {
      removed.push({
        id: prev.id,
        title: prev.title,
        previousStatus: prev.status,
        currentStatus: 'MISSING',
        change: 'removed',
        previousFailingStep: prev.failure?.stepIndex,
      });
    }
  }

  return {
    currentRunId: current.runId,
    previousRunId: previous.runId,
    sameTargetOrigin,
    sameConfigHash,
    warnings,
    currentTargetOrigin: current.targetOrigin,
    previousTargetOrigin: previous.targetOrigin,
    regressions,
    fixes,
    unchanged,
    added,
    removed,
    deltas: {
      httpErrors: countHttpErrors(current) - countHttpErrors(previous),
      consoleErrors: countConsoleErrors(current) - countConsoleErrors(previous),
    },
  };
}
