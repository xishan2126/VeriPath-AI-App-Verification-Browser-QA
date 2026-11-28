import fs from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import {
  type AccessibilityViolationRecord,
  aggregateRunSummary,
  type ConsoleEventRecord,
  DEFAULT_ASSURANCE_NOTE,
  describeJourneyStep,
  determineOverallStatus,
  type ErrorClass,
  isLocalOrigin,
  isOriginAllowed,
  type JourneyDefinition,
  type JourneyResult,
  type JourneyStep,
  type NetworkEventRecord,
  type NormalizedVeripathConfig,
  OriginPolicyError,
  REPORT_SCHEMA_VERSION,
  type ResultStatus,
  redactText,
  resolveRuntimeEnvString,
  resolveTargetUrl,
  type StepResult,
  sanitizeSlug,
  sanitizeUrlForReport,
  VERIPATH_VERSION,
  type VerificationReport,
} from '@veripath/core';
import {
  buildManifestAndWrite,
  collectGitMetadata,
  createRunId,
  ensureJourneyDirectory,
  ensureRunDirectories,
  writeJsonArtifact,
  writeLatestPointer,
  writeTextArtifact,
} from '@veripath/evidence';
import { renderHtmlReport, renderMarkdownReport } from '@veripath/reporter';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright';
import { resolveLocator } from './selectors.js';

export interface RunOptions {
  journeyIds?: string[];
  profile?: string;
  headless?: boolean;
  allowDestructive?: boolean;
}

export interface RunExecutionOutput {
  report: VerificationReport;
  runDir: string;
  reportJsonPath: string;
  reportMdPath: string;
  reportHtmlPath: string;
  manifestPath: string;
}

interface ObservedResponse {
  url: string;
  status: number;
  statusText: string;
  method: string;
}

class OriginBlockedSignal extends Error {
  constructor(
    message: string,
    public readonly blockedUrl: string,
  ) {
    super(message);
    this.name = 'OriginBlockedSignal';
  }
}

function classifyPlaywrightError(err: unknown, originBlockedMessage?: string | null): ErrorClass {
  if (
    originBlockedMessage ||
    err instanceof OriginBlockedSignal ||
    err instanceof OriginPolicyError
  ) {
    return 'ORIGIN_BLOCKED';
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/Timeout \d+ms exceeded|waiting for|ERR_TIMED_OUT/i.test(msg)) {
    return 'TIMEOUT';
  }
  if (/net::ERR_BLOCKED_BY_CLIENT/i.test(msg)) {
    return 'NAVIGATION_BLOCKED';
  }
  if (/net::ERR_/i.test(msg)) {
    return 'NETWORK_ERROR';
  }
  if (/Accessibility baseline failed/i.test(msg)) {
    return 'ACCESSIBILITY_VIOLATION';
  }
  if (/Expected /i.test(msg)) {
    return 'ASSERTION';
  }
  return 'RUNTIME_ERROR';
}

function resolveStepSecretsAndEnvVars(journey: JourneyDefinition): {
  missingVars: string[];
  secrets: string[];
} {
  const missingVars = new Set<string>();
  const secrets = new Set<string>();

  for (const step of journey.steps) {
    const candidates: string[] = [];
    if ('fill' in step) candidates.push(step.fill.value);
    if ('select' in step) candidates.push(step.select.value);

    for (const raw of candidates) {
      const res = resolveRuntimeEnvString(raw);
      for (const m of res.missingVars) missingVars.add(m);
      for (const s of res.secrets) secrets.add(s);
    }
  }

  return {
    missingVars: Array.from(missingVars),
    secrets: Array.from(secrets),
  };
}

function selectJourneys(
  config: NormalizedVeripathConfig,
  options: RunOptions,
): { journeys: JourneyDefinition[]; profileViewport?: string } {
  let selected = config.journeys as JourneyDefinition[];
  let profileViewport: string | undefined;

  if (options.profile) {
    const profile = config.profiles[options.profile];
    if (!profile) {
      throw new Error(
        `Unknown profile "${options.profile}". Available: ${Object.keys(config.profiles).join(', ') || 'none'}`,
      );
    }
    profileViewport = profile.viewport;
    const allowedSet = new Set(profile.journeys);
    selected = selected.filter((j) => allowedSet.has(j.id));
  }

  if (options.journeyIds && options.journeyIds.length > 0) {
    const requested = new Set(options.journeyIds);
    for (const id of requested) {
      if (!config.journeys.some((j) => j.id === id)) {
        throw new Error(`Unknown journey id "${id}"`);
      }
    }
    selected = selected.filter((j) => requested.has(j.id));
  }

  return {
    journeys: selected.slice(0, config.limits.maxJourneys),
    profileViewport,
  };
}

async function executeStep(
  page: Page,
  step: JourneyStep,
  config: NormalizedVeripathConfig,
  observedResponses: ObservedResponse[],
  a11yViolations: AccessibilityViolationRecord[],
  getOriginBlocked: () => string | null,
): Promise<void> {
  const timeout = config.browser.actionTimeoutMs;
  const navTimeout = config.browser.defaultTimeoutMs;

  if ('open' in step) {
    const targetUrl = resolveTargetUrl(
      step.open,
      config.project.baseUrl,
      config.project.allowedOrigins,
    );
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: navTimeout });
    const blocked = getOriginBlocked();
    if (blocked) {
      throw new OriginBlockedSignal(blocked, blocked);
    }
    if (!isOriginAllowed(page.url(), config.project.allowedOrigins)) {
      throw new OriginBlockedSignal(
        `Page navigated outside allowed origins to ${sanitizeUrlForReport(page.url())}`,
        page.url(),
      );
    }
    return;
  }

  if ('click' in step) {
    await resolveLocator(page, step.click).click({ timeout });
    const blocked = getOriginBlocked();
    if (blocked) {
      throw new OriginBlockedSignal(blocked, blocked);
    }
    return;
  }

  if ('fill' in step) {
    const { resolved } = resolveRuntimeEnvString(step.fill.value);
    await resolveLocator(page, step.fill.target).fill(resolved, { timeout });
    return;
  }

  if ('select' in step) {
    const { resolved } = resolveRuntimeEnvString(step.select.value);
    await resolveLocator(page, step.select.target).selectOption(resolved, { timeout });
    return;
  }

  if ('check' in step) {
    await resolveLocator(page, step.check).check({ timeout });
    return;
  }

  if ('uncheck' in step) {
    await resolveLocator(page, step.uncheck).uncheck({ timeout });
    return;
  }

  if ('press' in step) {
    if (step.press.target) {
      await resolveLocator(page, step.press.target).press(step.press.key, { timeout });
    } else {
      await page.keyboard.press(step.press.key);
    }
    return;
  }

  if ('waitFor' in step) {
    const waitTimeout = step.waitFor.timeoutMs ?? navTimeout;
    if (step.waitFor.visible) {
      await resolveLocator(page, step.waitFor.visible).waitFor({
        state: 'visible',
        timeout: waitTimeout,
      });
    }
    if (step.waitFor.hidden) {
      await resolveLocator(page, step.waitFor.hidden).waitFor({
        state: 'hidden',
        timeout: waitTimeout,
      });
    }
    if (step.waitFor.url) {
      const expected = step.waitFor.url;
      await page.waitForURL(
        (u) =>
          u.pathname === expected || u.toString() === expected || u.toString().includes(expected),
        { timeout: waitTimeout },
      );
    }
    const blocked = getOriginBlocked();
    if (blocked) {
      throw new OriginBlockedSignal(blocked, blocked);
    }
    return;
  }

  if ('expect' in step) {
    const exp = step.expect;

    if (exp.url !== undefined) {
      const deadline = Date.now() + timeout;
      let matched = false;
      while (Date.now() < deadline) {
        const current = new URL(page.url());
        if (
          current.pathname === exp.url ||
          current.toString() === exp.url ||
          `${current.pathname}${current.search}` === exp.url
        ) {
          matched = true;
          break;
        }
        await page.waitForTimeout(100);
      }
      if (!matched) {
        throw new Error(
          `Expected URL "${exp.url}", observed "${sanitizeUrlForReport(page.url())}"`,
        );
      }
    }

    if (exp.visible !== undefined) {
      await resolveLocator(page, exp.visible).waitFor({ state: 'visible', timeout });
    }

    if (exp.hidden !== undefined) {
      await resolveLocator(page, exp.hidden).waitFor({ state: 'hidden', timeout });
    }

    if (exp.text !== undefined) {
      const expectedText = typeof exp.text === 'string' ? exp.text : exp.text.contains;
      const target = typeof exp.text === 'object' ? exp.text.target : undefined;
      const locator = target ? resolveLocator(page, target) : page.locator('body');
      const deadline = Date.now() + timeout;
      let actual = '';
      let found = false;
      while (Date.now() < deadline) {
        try {
          actual = (await locator.textContent({ timeout: Math.min(1000, timeout) })) ?? '';
          if (actual.includes(expectedText)) {
            found = true;
            break;
          }
        } catch {
          // retry until timeout
        }
        await page.waitForTimeout(100);
      }
      if (!found) {
        throw new Error(
          `Expected text containing "${expectedText}", observed "${actual.slice(0, 180)}"`,
        );
      }
    }

    if (exp.status !== undefined) {
      const matching = [...observedResponses].reverse().find((r) => r.status === exp.status);
      if (!matching) {
        const last = observedResponses.at(-1);
        throw new Error(
          `Expected HTTP status ${exp.status}, observed ${last ? `${last.status} on ${last.method} ${last.url}` : 'no HTTP responses'}`,
        );
      }
    }

    if (exp.response !== undefined) {
      const urlFilter = exp.response.url;
      const matching = [...observedResponses]
        .reverse()
        .find(
          (r) => r.status === exp.response?.status && (!urlFilter || r.url.includes(urlFilter)),
        );
      if (!matching) {
        const related = urlFilter
          ? [...observedResponses].reverse().find((r) => r.url.includes(urlFilter))
          : observedResponses.at(-1);
        throw new Error(
          `Expected response status ${exp.response.status}${urlFilter ? ` for "${urlFilter}"` : ''}, observed ${related ? `${related.status} on ${related.url}` : 'none'}`,
        );
      }
    }

    if (exp.noHorizontalOverflow) {
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      if (metrics.scrollWidth > metrics.clientWidth) {
        throw new Error(
          `Expected no horizontal overflow, observed scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`,
        );
      }
    }

    if (exp.a11y) {
      const axeResults = await new AxeBuilder({ page }).analyze();
      const targetImpacts = new Set(exp.a11y.impacts ?? ['critical', 'serious']);
      const records: AccessibilityViolationRecord[] = axeResults.violations.map((v) => ({
        id: v.id,
        impact: (v.impact as AccessibilityViolationRecord['impact']) ?? 'unknown',
        description: v.description,
        helpUrl: v.helpUrl,
        nodes: v.nodes.slice(0, 10).map((n) => ({
          target: n.target.map(String),
          failureSummary: n.failureSummary,
        })),
      }));
      a11yViolations.push(...records);

      const matchingImpacts = records.filter((v) =>
        targetImpacts.has(v.impact as 'critical' | 'serious' | 'moderate' | 'minor'),
      );
      const failOnViolation = exp.a11y.failOnViolation ?? true;
      if (failOnViolation && matchingImpacts.length > 0) {
        throw new Error(
          `Accessibility baseline failed with ${matchingImpacts.length} violation(s): ${matchingImpacts.map((v) => `${v.id}(${v.impact})`).join(', ')}`,
        );
      }
    }
  }
}

export async function runVerification(
  config: NormalizedVeripathConfig,
  options: RunOptions = {},
): Promise<RunExecutionOutput> {
  const startedDate = new Date();
  const runId = createRunId(startedDate);
  const { runDir, journeysDir } = ensureRunDirectories(config.report.outputDirectory, runId);
  const git = collectGitMetadata(config.projectRoot);

  const { journeys: selectedJourneys, profileViewport } = selectJourneys(config, options);
  const chromiumConfigured = config.browser.engines.includes('chromium');
  const headless = options.headless ?? config.browser.headless;

  let browser: Browser | null = null;
  let browserVersion = 'unavailable';

  const needsBrowser =
    chromiumConfigured &&
    selectedJourneys.some(
      (j) =>
        !j.skip &&
        !(
          j.destructive &&
          !isLocalOrigin(config.project.targetOrigin) &&
          !options.allowDestructive
        ) &&
        resolveStepSecretsAndEnvVars(j).missingVars.length === 0,
    );

  if (needsBrowser) {
    browser = await chromium.launch({ headless });
    browserVersion = browser.version();
  }

  const results: JourneyResult[] = [];
  let totalScreenshots = 0;

  try {
    const runStartMs = Date.now();

    for (const journey of selectedJourneys) {
      const journeySlug = sanitizeSlug(journey.id);
      const journeyDir = ensureJourneyDirectory(journeysDir, journey.id);
      const viewportName = journey.viewport ?? profileViewport ?? 'desktop';
      const viewport = config.browser.viewports[viewportName] ?? { width: 1440, height: 900 };
      const jStartedAt = new Date().toISOString();
      const jStartMs = Date.now();

      const writeJourneyLogs = (
        steps: StepResult[],
        consoleErrors: ConsoleEventRecord[],
        consoleWarnings: ConsoleEventRecord[],
        networkFailures: NetworkEventRecord[],
      ) => {
        writeJsonArtifact(journeyDir, 'steps.json', steps);
        writeJsonArtifact(journeyDir, 'console.json', {
          errors: consoleErrors,
          warnings: consoleWarnings,
        });
        writeJsonArtifact(journeyDir, 'network.json', networkFailures);
      };

      // Handle non-chromium config
      if (!chromiumConfigured) {
        const res: JourneyResult = {
          id: journey.id,
          title: journey.title,
          tags: journey.tags ?? [],
          required: journey.required ?? true,
          status: 'NOT_CONFIGURED',
          statusReason:
            'Chromium is not enabled in browser.engines (only Chromium is supported in v1)',
          viewportName,
          viewport,
          durationMs: 0,
          startedAt: jStartedAt,
          endedAt: new Date().toISOString(),
          configuredStepCount: journey.steps.length,
          steps: [],
          consoleErrors: [],
          consoleWarnings: [],
          networkFailures: [],
          accessibilityViolations: [],
          artifacts: {
            stepsPath: `journeys/${journeySlug}/steps.json`,
            consolePath: `journeys/${journeySlug}/console.json`,
            networkPath: `journeys/${journeySlug}/network.json`,
          },
        };
        writeJourneyLogs([], [], [], []);
        results.push(res);
        continue;
      }

      // Handle skipped journeys (never counted as PASS)
      if (journey.skip) {
        const res: JourneyResult = {
          id: journey.id,
          title: journey.title,
          tags: journey.tags ?? [],
          required: journey.required ?? true,
          status: 'SKIPPED',
          statusReason: journey.skipReason ?? 'Skipped by journey configuration',
          viewportName,
          viewport,
          durationMs: 0,
          startedAt: jStartedAt,
          endedAt: new Date().toISOString(),
          configuredStepCount: journey.steps.length,
          steps: [],
          consoleErrors: [],
          consoleWarnings: [],
          networkFailures: [],
          accessibilityViolations: [],
          artifacts: {
            stepsPath: `journeys/${journeySlug}/steps.json`,
            consolePath: `journeys/${journeySlug}/console.json`,
            networkPath: `journeys/${journeySlug}/network.json`,
          },
        };
        writeJourneyLogs([], [], [], []);
        results.push(res);
        continue;
      }

      // Handle destructive journeys against non-local targets
      if (
        journey.destructive &&
        !isLocalOrigin(config.project.targetOrigin) &&
        !options.allowDestructive
      ) {
        const res: JourneyResult = {
          id: journey.id,
          title: journey.title,
          tags: journey.tags ?? [],
          required: journey.required ?? true,
          status: 'BLOCKED',
          statusReason:
            'Destructive journey is blocked against non-local target without explicit approval',
          viewportName,
          viewport,
          durationMs: 0,
          startedAt: jStartedAt,
          endedAt: new Date().toISOString(),
          configuredStepCount: journey.steps.length,
          steps: [],
          consoleErrors: [],
          consoleWarnings: [],
          networkFailures: [],
          accessibilityViolations: [],
          artifacts: {
            stepsPath: `journeys/${journeySlug}/steps.json`,
            consolePath: `journeys/${journeySlug}/console.json`,
            networkPath: `journeys/${journeySlug}/network.json`,
          },
        };
        writeJourneyLogs([], [], [], []);
        results.push(res);
        continue;
      }

      // Check missing environment variables before running
      const { missingVars, secrets } = resolveStepSecretsAndEnvVars(journey);
      if (missingVars.length > 0) {
        const res: JourneyResult = {
          id: journey.id,
          title: journey.title,
          tags: journey.tags ?? [],
          required: journey.required ?? true,
          status: 'NOT_CONFIGURED',
          statusReason: `Missing environment variable(s): ${missingVars.join(', ')}`,
          viewportName,
          viewport,
          durationMs: 0,
          startedAt: jStartedAt,
          endedAt: new Date().toISOString(),
          configuredStepCount: journey.steps.length,
          steps: [],
          consoleErrors: [],
          consoleWarnings: [],
          networkFailures: [],
          accessibilityViolations: [],
          artifacts: {
            stepsPath: `journeys/${journeySlug}/steps.json`,
            consolePath: `journeys/${journeySlug}/console.json`,
            networkPath: `journeys/${journeySlug}/network.json`,
          },
        };
        writeJourneyLogs([], [], [], []);
        results.push(res);
        continue;
      }

      // Enforce global maxRunDurationMs limit
      if (Date.now() - runStartMs > config.limits.maxRunDurationMs) {
        const res: JourneyResult = {
          id: journey.id,
          title: journey.title,
          tags: journey.tags ?? [],
          required: journey.required ?? true,
          status: 'BLOCKED',
          statusReason: `Run exceeded maxRunDurationMs limit (${config.limits.maxRunDurationMs}ms)`,
          viewportName,
          viewport,
          durationMs: 0,
          startedAt: jStartedAt,
          endedAt: new Date().toISOString(),
          configuredStepCount: journey.steps.length,
          steps: [],
          consoleErrors: [],
          consoleWarnings: [],
          networkFailures: [],
          accessibilityViolations: [],
          artifacts: {
            stepsPath: `journeys/${journeySlug}/steps.json`,
            consolePath: `journeys/${journeySlug}/console.json`,
            networkPath: `journeys/${journeySlug}/network.json`,
          },
        };
        writeJourneyLogs([], [], [], []);
        results.push(res);
        continue;
      }

      const redactionOpts = {
        customPatterns: config.report.redact,
        extraSecrets: secrets,
      };
      const redact = (value: string) => redactText(value, redactionOpts);

      const stepResults: StepResult[] = [];
      const consoleErrors: ConsoleEventRecord[] = [];
      const consoleWarnings: ConsoleEventRecord[] = [];
      const networkFailures: NetworkEventRecord[] = [];
      const observedResponses: ObservedResponse[] = [];
      const a11yViolations: AccessibilityViolationRecord[] = [];

      let context: BrowserContext | null = null;
      let originBlockedMessage: string | null = null;
      let journeyStatus: ResultStatus = 'PASS';
      let failingStepIndex: number | undefined;
      let failingAction: string | undefined;
      let failingExpected: string | undefined;
      let failingObserved: string | undefined;
      let screenshotRelPath: string | undefined;
      let traceRelPath: string | undefined;
      let tracingStarted = false;

      try {
        const storageStateOption =
          config.browser.storageStatePath && fs.existsSync(config.browser.storageStatePath)
            ? config.browser.storageStatePath
            : undefined;

        if (!browser) {
          throw new Error('Chromium browser instance was not initialized');
        }

        context = await browser.newContext({
          viewport,
          storageState: storageStateOption,
        });

        if (config.report.saveTraceOnFailure) {
          await context.tracing.start({ screenshots: true, snapshots: true });
          tracingStarted = true;
        }

        // Strict origin allowlist enforcement on navigation requests and 3xx redirects
        await context.route('**/*', async (route) => {
          const req = route.request();
          const reqUrl = req.url();
          if (req.isNavigationRequest()) {
            if (!isOriginAllowed(reqUrl, config.project.allowedOrigins)) {
              const safeReqUrl = sanitizeUrlForReport(reqUrl);
              originBlockedMessage = `Blocked navigation to disallowed origin: ${safeReqUrl} (allowed: ${config.project.allowedOrigins.join(', ')})`;
              if (networkFailures.length < config.limits.maxLogEntries) {
                networkFailures.push({
                  timestamp: new Date().toISOString(),
                  kind: 'blocked_origin',
                  method: req.method(),
                  url: redact(safeReqUrl),
                  failureText: 'Blocked by VeriPath origin allowlist policy',
                });
              }
              await route.abort('blockedbyclient').catch(() => undefined);
              return;
            }

            try {
              const fetched = await route.fetch({
                maxRedirects: 0,
                timeout: config.browser.defaultTimeoutMs,
              });
              const status = fetched.status();
              const location = fetched.headers().location;
              if (status >= 300 && status < 400 && location) {
                const redirectTarget = new URL(location, reqUrl).toString();
                if (!isOriginAllowed(redirectTarget, config.project.allowedOrigins)) {
                  const safeRedirectUrl = sanitizeUrlForReport(redirectTarget);
                  originBlockedMessage = `Blocked redirect to disallowed origin: ${safeRedirectUrl} (allowed: ${config.project.allowedOrigins.join(', ')})`;
                  if (networkFailures.length < config.limits.maxLogEntries) {
                    networkFailures.push({
                      timestamp: new Date().toISOString(),
                      kind: 'blocked_origin',
                      method: req.method(),
                      url: redact(safeRedirectUrl),
                      status,
                      redirectedTo: redact(safeRedirectUrl),
                      failureText: 'Redirect blocked by VeriPath origin allowlist policy',
                    });
                  }
                  await route.abort('blockedbyclient').catch(() => undefined);
                  return;
                }
              }
              await route.fulfill({ response: fetched }).catch(() => undefined);
              return;
            } catch {
              await route.abort('timedout').catch(() => undefined);
              return;
            }
          }
          await route.continue().catch(() => undefined);
        });

        const page = await context.newPage();

        if (config.report.captureConsole) {
          page.on('pageerror', (err) => {
            if (consoleErrors.length < config.limits.maxLogEntries) {
              consoleErrors.push({
                timestamp: new Date().toISOString(),
                level: 'pageerror',
                text: redact(err.message || String(err)),
              });
            }
          });

          page.on('console', (msg) => {
            const type = msg.type();
            if (type === 'error' && consoleErrors.length < config.limits.maxLogEntries) {
              const loc = msg.location();
              consoleErrors.push({
                timestamp: new Date().toISOString(),
                level: 'error',
                text: redact(msg.text()),
                location: loc.url ? sanitizeUrlForReport(loc.url) : undefined,
              });
            } else if (type === 'warning' && consoleWarnings.length < config.limits.maxLogEntries) {
              const loc = msg.location();
              consoleWarnings.push({
                timestamp: new Date().toISOString(),
                level: 'warning',
                text: redact(msg.text()),
                location: loc.url ? sanitizeUrlForReport(loc.url) : undefined,
              });
            }
          });
        }

        if (config.report.captureNetworkFailures) {
          page.on('requestfailed', (req) => {
            if (networkFailures.length < config.limits.maxLogEntries) {
              const safeUrl = redact(sanitizeUrlForReport(req.url()));
              networkFailures.push({
                timestamp: new Date().toISOString(),
                kind: 'requestfailed',
                method: req.method(),
                url: safeUrl,
                failureText: redact(req.failure()?.errorText ?? 'request failed'),
              });
            }
          });

          page.on('response', (res) => {
            const safeUrl = redact(sanitizeUrlForReport(res.url()));
            const status = res.status();
            const method = res.request().method();
            observedResponses.push({
              url: safeUrl,
              status,
              statusText: res.statusText(),
              method,
            });
            if (status >= 400 && networkFailures.length < config.limits.maxLogEntries) {
              networkFailures.push({
                timestamp: new Date().toISOString(),
                kind: 'http_error',
                method,
                url: safeUrl,
                status,
                statusText: res.statusText(),
              });
            }
          });
        }

        const stepsToRun = journey.steps.slice(0, config.limits.maxStepsPerJourney);

        for (let i = 0; i < stepsToRun.length; i++) {
          const step = stepsToRun[i];
          if (!step) continue;
          const stepNum = i + 1;
          const { action, description } = describeJourneyStep(step);
          const stepStart = Date.now();

          try {
            await executeStep(
              page,
              step,
              config,
              observedResponses,
              a11yViolations,
              () => originBlockedMessage,
            );

            let stepShotRel: string | undefined;
            if (
              config.report.screenshotEachStep &&
              totalScreenshots < config.limits.maxScreenshots
            ) {
              const shotName = `step-${stepNum}.png`;
              await page.screenshot({ path: `${journeyDir}/${shotName}` });
              totalScreenshots += 1;
              stepShotRel = `journeys/${journeySlug}/${shotName}`;
            }

            stepResults.push({
              index: stepNum,
              action,
              description: redact(description),
              status: 'PASS',
              durationMs: Date.now() - stepStart,
              url: redact(sanitizeUrlForReport(page.url())),
              screenshotPath: stepShotRel,
            });
          } catch (err) {
            const errorClass = classifyPlaywrightError(err, originBlockedMessage);
            const rawMsg =
              originBlockedMessage ?? (err instanceof Error ? err.message : String(err));
            const cleanMsg = redact(rawMsg);
            const isBlocked =
              errorClass === 'ORIGIN_BLOCKED' || errorClass === 'NAVIGATION_BLOCKED';
            const stepStatus: ResultStatus = isBlocked ? 'BLOCKED' : 'FAIL';
            journeyStatus = stepStatus;
            failingStepIndex = stepNum;
            failingAction = action;
            failingExpected = redact(description);

            const recentHttpErr = [...networkFailures]
              .reverse()
              .find((n) => n.kind === 'http_error' && (n.status ?? 0) >= 500);
            failingObserved = recentHttpErr
              ? `${cleanMsg} (observed ${recentHttpErr.method} ${recentHttpErr.url} returned HTTP ${recentHttpErr.status})`
              : cleanMsg;

            if (
              config.report.screenshotOnFailure &&
              totalScreenshots < config.limits.maxScreenshots
            ) {
              try {
                await page.screenshot({ path: `${journeyDir}/screenshot.png` });
                totalScreenshots += 1;
                screenshotRelPath = `journeys/${journeySlug}/screenshot.png`;
              } catch {
                // Page may already be closed or crashed
              }
            }

            stepResults.push({
              index: stepNum,
              action,
              description: redact(description),
              status: stepStatus,
              durationMs: Date.now() - stepStart,
              url: redact(sanitizeUrlForReport(page.url())),
              errorClass,
              errorMessage: cleanMsg,
              screenshotPath: screenshotRelPath,
            });

            break;
          }
        }

        if (tracingStarted) {
          if (journeyStatus !== 'PASS') {
            const traceDest = `${journeyDir}/trace.zip`;
            await context.tracing.stop({ path: traceDest });
            const stat = fs.statSync(traceDest);
            if (stat.size <= config.limits.maxTraceBytes) {
              traceRelPath = `journeys/${journeySlug}/trace.zip`;
            } else {
              fs.rmSync(traceDest, { force: true });
            }
          } else {
            await context.tracing.stop();
          }
          tracingStarted = false;
        }
      } finally {
        if (tracingStarted && context) {
          try {
            await context.tracing.stop();
          } catch {
            // ignore cleanup errors
          }
        }
        if (context) {
          await context.close();
        }
      }

      const stepsRel = `journeys/${journeySlug}/steps.json`;
      const consoleRel = `journeys/${journeySlug}/console.json`;
      const networkRel = `journeys/${journeySlug}/network.json`;
      writeJourneyLogs(stepResults, consoleErrors, consoleWarnings, networkFailures);

      const reproduce = stepResults
        .slice(0, failingStepIndex ?? stepResults.length)
        .map((s) => s.description);

      results.push({
        id: journey.id,
        title: journey.title,
        tags: journey.tags ?? [],
        required: journey.required ?? true,
        status: journeyStatus,
        viewportName,
        viewport,
        durationMs: Date.now() - jStartMs,
        startedAt: jStartedAt,
        endedAt: new Date().toISOString(),
        configuredStepCount: journey.steps.length,
        steps: stepResults,
        consoleErrors,
        consoleWarnings,
        networkFailures,
        accessibilityViolations: a11yViolations,
        failure:
          failingStepIndex !== undefined
            ? {
                stepIndex: failingStepIndex,
                action: failingAction ?? 'step',
                expected: failingExpected ?? '',
                observed: failingObserved ?? '',
                reproduce,
                screenshotPath: screenshotRelPath,
                tracePath: traceRelPath,
                consoleLogPath: consoleRel,
                networkLogPath: networkRel,
              }
            : undefined,
        artifacts: {
          stepsPath: stepsRel,
          screenshotPath: screenshotRelPath,
          tracePath: traceRelPath,
          consolePath: consoleRel,
          networkPath: networkRel,
        },
      });
    }
  } finally {
    if (browser) {
      await browser.close();
    }
  }

  const endedDate = new Date();
  const report: VerificationReport = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    veripathVersion: VERIPATH_VERSION,
    runId,
    startedAt: startedDate.toISOString(),
    endedAt: endedDate.toISOString(),
    durationMs: endedDate.getTime() - startedDate.getTime(),
    projectName: config.project.name,
    targetOrigin: config.project.targetOrigin,
    baseUrl: config.project.baseUrl,
    allowedOrigins: config.project.allowedOrigins,
    configHash: config.configHash,
    git,
    browser: {
      name: 'chromium',
      version: browserVersion,
    },
    overallStatus: determineOverallStatus(results),
    assuranceNote: DEFAULT_ASSURANCE_NOTE,
    redaction: {
      applied: true,
      warnings: [],
    },
    summary: aggregateRunSummary(results),
    journeys: results,
  };

  const reportJsonPath = writeJsonArtifact(runDir, 'report.json', report);
  const reportMdPath = writeTextArtifact(runDir, 'report.md', renderMarkdownReport(report));
  const reportHtmlPath = writeTextArtifact(runDir, 'index.html', renderHtmlReport(report));
  buildManifestAndWrite(runDir, report);
  const manifestPath = `${runDir}/manifest.json`;
  writeLatestPointer(config.report.outputDirectory, runId);

  return {
    report,
    runDir,
    reportJsonPath,
    reportMdPath,
    reportHtmlPath,
    manifestPath,
  };
}
