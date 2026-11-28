export const VERIPATH_VERSION = '0.1.0';
export const REPORT_SCHEMA_VERSION = 1;
export const CONFIG_SCHEMA_VERSION = 1;

export const RESULT_STATUSES = ['PASS', 'FAIL', 'SKIPPED', 'BLOCKED', 'NOT_CONFIGURED'] as const;
export type ResultStatus = (typeof RESULT_STATUSES)[number];

export const ERROR_CLASSES = [
  'TIMEOUT',
  'ASSERTION',
  'NAVIGATION_BLOCKED',
  'ORIGIN_BLOCKED',
  'NETWORK_ERROR',
  'HTTP_ERROR',
  'PAGE_ERROR',
  'SELECTOR_NOT_FOUND',
  'CONFIG_ERROR',
  'RUNTIME_ERROR',
  'ACCESSIBILITY_VIOLATION',
] as const;
export type ErrorClass = (typeof ERROR_CLASSES)[number];

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ConsoleEventRecord {
  timestamp: string;
  level: 'error' | 'warning' | 'pageerror';
  text: string;
  location?: string;
}

export interface NetworkEventRecord {
  timestamp: string;
  kind: 'requestfailed' | 'http_error' | 'redirect' | 'blocked_origin';
  method: string;
  url: string;
  status?: number;
  statusText?: string;
  failureText?: string;
  redirectedTo?: string;
}

export interface AccessibilityViolationRecord {
  id: string;
  impact: 'critical' | 'serious' | 'moderate' | 'minor' | 'unknown';
  description: string;
  helpUrl: string;
  nodes: Array<{
    target: string[];
    failureSummary?: string;
  }>;
}

export interface StepResult {
  index: number;
  action: string;
  description: string;
  status: ResultStatus;
  durationMs: number;
  url?: string;
  errorClass?: ErrorClass;
  errorMessage?: string;
  screenshotPath?: string;
}

export interface JourneyFailureEvidence {
  stepIndex: number;
  action: string;
  expected: string;
  observed: string;
  reproduce: string[];
  screenshotPath?: string;
  tracePath?: string;
  consoleLogPath?: string;
  networkLogPath?: string;
}

export interface JourneyResult {
  id: string;
  title: string;
  tags: string[];
  required: boolean;
  status: ResultStatus;
  statusReason?: string;
  viewportName: string;
  viewport: ViewportSize;
  durationMs: number;
  startedAt: string;
  endedAt: string;
  configuredStepCount: number;
  steps: StepResult[];
  consoleErrors: ConsoleEventRecord[];
  consoleWarnings: ConsoleEventRecord[];
  networkFailures: NetworkEventRecord[];
  accessibilityViolations: AccessibilityViolationRecord[];
  failure?: JourneyFailureEvidence;
  artifacts: {
    stepsPath?: string;
    screenshotPath?: string;
    tracePath?: string;
    consolePath?: string;
    networkPath?: string;
  };
}

export interface RunSummary {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  blocked: number;
  notConfigured: number;
  requiredFailedOrBlocked: number;
}

export interface GitMetadata {
  commit: string | null;
  branch: string | null;
  dirty: boolean | null;
}

export interface ArtifactDigest {
  relativePath: string;
  sha256: string;
  bytes: number;
}

export interface VerificationReport {
  schemaVersion: number;
  veripathVersion: string;
  runId: string;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  projectName: string;
  targetOrigin: string;
  baseUrl: string;
  allowedOrigins: string[];
  configHash: string;
  git: GitMetadata;
  browser: {
    name: string;
    version: string;
  };
  overallStatus: ResultStatus;
  assuranceNote: string;
  redaction: {
    applied: boolean;
    warnings: string[];
  };
  summary: RunSummary;
  journeys: JourneyResult[];
}

export interface RunManifest {
  schemaVersion: number;
  veripathVersion: string;
  runId: string;
  startedAt: string;
  endedAt: string;
  targetOrigin: string;
  configHash: string;
  git: GitMetadata;
  browser: {
    name: string;
    version: string;
  };
  overallStatus: ResultStatus;
  redaction: {
    applied: boolean;
    warnings: string[];
  };
  artifacts: ArtifactDigest[];
}

export interface JourneyComparisonItem {
  id: string;
  title: string;
  previousStatus: ResultStatus | 'MISSING';
  currentStatus: ResultStatus | 'MISSING';
  change:
    | 'regressed'
    | 'fixed'
    | 'unchanged_pass'
    | 'unchanged_fail'
    | 'added'
    | 'removed'
    | 'other';
  previousFailingStep?: number;
  currentFailingStep?: number;
}

export interface RunComparison {
  currentRunId: string;
  previousRunId: string;
  sameTargetOrigin: boolean;
  sameConfigHash: boolean;
  warnings: string[];
  currentTargetOrigin: string;
  previousTargetOrigin: string;
  regressions: JourneyComparisonItem[];
  fixes: JourneyComparisonItem[];
  unchanged: JourneyComparisonItem[];
  added: JourneyComparisonItem[];
  removed: JourneyComparisonItem[];
  deltas: {
    httpErrors: number;
    consoleErrors: number;
  };
}
