import type { JourneyStep, SelectorSpec } from './config.js';
import type { JourneyResult, ResultStatus, RunSummary } from './types.js';

export const DEFAULT_ASSURANCE_NOTE =
  'VeriPath reports only what the configured browser journeys verified against the target environment. A PASS result does not establish that the application is bug-free, accessible, or production-safe.';

export function aggregateRunSummary(journeys: JourneyResult[]): RunSummary {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let blocked = 0;
  let notConfigured = 0;
  let requiredFailedOrBlocked = 0;

  for (const journey of journeys) {
    switch (journey.status) {
      case 'PASS':
        passed += 1;
        break;
      case 'FAIL':
        failed += 1;
        if (journey.required) requiredFailedOrBlocked += 1;
        break;
      case 'SKIPPED':
        skipped += 1;
        break;
      case 'BLOCKED':
        blocked += 1;
        if (journey.required) requiredFailedOrBlocked += 1;
        break;
      case 'NOT_CONFIGURED':
        notConfigured += 1;
        break;
    }
  }

  return {
    total: journeys.length,
    passed,
    failed,
    skipped,
    blocked,
    notConfigured,
    requiredFailedOrBlocked,
  };
}

/**
 * Determines overall run status without ever counting SKIPPED, BLOCKED, or NOT_CONFIGURED as PASS.
 */
export function determineOverallStatus(journeys: JourneyResult[]): ResultStatus {
  if (journeys.length === 0) {
    return 'NOT_CONFIGURED';
  }
  const summary = aggregateRunSummary(journeys);
  if (summary.failed > 0) {
    return 'FAIL';
  }
  if (summary.blocked > 0) {
    return 'BLOCKED';
  }
  if (summary.passed === 0 && summary.notConfigured > 0) {
    return 'NOT_CONFIGURED';
  }
  if (summary.passed === 0 && summary.skipped > 0) {
    return 'SKIPPED';
  }
  if (summary.passed > 0) {
    return 'PASS';
  }
  return 'NOT_CONFIGURED';
}

export function formatSelectorLabel(selector: SelectorSpec): string {
  if (typeof selector === 'string') {
    return selector;
  }
  if ('role' in selector) {
    return selector.name ? `${selector.role} "${selector.name}"` : selector.role;
  }
  if ('label' in selector) return `label "${selector.label}"`;
  if ('placeholder' in selector) return `placeholder "${selector.placeholder}"`;
  if ('text' in selector) return `text "${selector.text}"`;
  if ('testId' in selector) return `testId "${selector.testId}"`;
  return `css "${selector.css}"`;
}

export function describeJourneyStep(step: JourneyStep): { action: string; description: string } {
  if ('open' in step) {
    return { action: 'open', description: `open ${step.open}` };
  }
  if ('click' in step) {
    return { action: 'click', description: `click ${formatSelectorLabel(step.click)}` };
  }
  if ('fill' in step) {
    const masked = step.fill.value.includes('${') ? '[ENV_VAR]' : `${step.fill.value.slice(0, 24)}`;
    return {
      action: 'fill',
      description: `fill ${formatSelectorLabel(step.fill.target)} with "${masked}"`,
    };
  }
  if ('select' in step) {
    return {
      action: 'select',
      description: `select "${step.select.value}" in ${formatSelectorLabel(step.select.target)}`,
    };
  }
  if ('check' in step) {
    return { action: 'check', description: `check ${formatSelectorLabel(step.check)}` };
  }
  if ('uncheck' in step) {
    return { action: 'uncheck', description: `uncheck ${formatSelectorLabel(step.uncheck)}` };
  }
  if ('press' in step) {
    return {
      action: 'press',
      description: step.press.target
        ? `press "${step.press.key}" on ${formatSelectorLabel(step.press.target)}`
        : `press "${step.press.key}"`,
    };
  }
  if ('waitFor' in step) {
    const parts: string[] = [];
    if (step.waitFor.visible) parts.push(`visible ${formatSelectorLabel(step.waitFor.visible)}`);
    if (step.waitFor.hidden) parts.push(`hidden ${formatSelectorLabel(step.waitFor.hidden)}`);
    if (step.waitFor.url) parts.push(`url "${step.waitFor.url}"`);
    return { action: 'waitFor', description: `waitFor ${parts.join(', ')}` };
  }
  if ('expect' in step) {
    const parts: string[] = [];
    if (step.expect.url) parts.push(`url "${step.expect.url}"`);
    if (step.expect.visible) parts.push(`visible ${formatSelectorLabel(step.expect.visible)}`);
    if (step.expect.hidden) parts.push(`hidden ${formatSelectorLabel(step.expect.hidden)}`);
    if (step.expect.text) {
      const txt =
        typeof step.expect.text === 'string' ? step.expect.text : step.expect.text.contains;
      parts.push(`text "${txt}"`);
    }
    if (step.expect.status !== undefined) parts.push(`status ${step.expect.status}`);
    if (step.expect.response) parts.push(`response ${step.expect.response.status}`);
    if (step.expect.noHorizontalOverflow) parts.push('no horizontal overflow');
    if (step.expect.a11y) parts.push('accessibility baseline');
    return { action: 'expect', description: `expect ${parts.join(', ')}` };
  }
  return { action: 'unknown', description: 'unknown step' };
}
