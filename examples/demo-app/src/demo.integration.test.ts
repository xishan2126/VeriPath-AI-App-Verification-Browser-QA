import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareRuns, parseConfigYaml } from '@veripath/core';
import { verifyReportBundle } from '@veripath/evidence';
import { exportJourneysToPlaywright, runDoctor, runVerification } from '@veripath/runner';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type DemoAppInstance, startDemoAppServer } from './server.js';

let demo: DemoAppInstance;
let tempRoot: string;

beforeAll(async () => {
  demo = await startDemoAppServer({ host: '127.0.0.1', port: 0, slowDelayMs: 4000 });
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veripath-e2e-'));
});

afterAll(async () => {
  await demo.close();
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

describe('VeriPath end-to-end demo integration', () => {
  it('runs passing, failing, timeout, origin-blocked, redacted, and skipped journeys against demo app', async () => {
    const doctor = await runDoctor(tempRoot);
    expect(doctor.browser.installed).toBe(true);

    const yamlConfig = `
version: 1
project:
  name: veripath-demo
  baseUrl: ${demo.url}
  allowedOrigins:
    - ${demo.url}
browser:
  engines: [chromium]
  defaultTimeoutMs: 1500
  actionTimeoutMs: 1200
  headless: true
  viewports:
    desktop: { width: 1280, height: 800 }
    mobile: { width: 390, height: 844 }
journeys:
  - id: home-renders
    title: Home page renders
    steps:
      - open: /
      - expect:
          url: "/"
      - expect:
          visible: main
          noHorizontalOverflow: true

  - id: sign-in-validation
    title: Empty sign-in shows validation
    steps:
      - open: /login
      - click:
          role: button
          name: Sign in
      - expect:
          visible: Email is required

  - id: create-project
    title: Create project persists to local fixture
    steps:
      - open: /projects/new
      - fill:
          target:
            label: Project name
          value: Mercury Launch
      - click:
          role: button
          name: Create project
      - expect:
          text: "Project created: Mercury Launch"

  - id: broken-route-console
    title: Broken route captures console errors and HTML report escapes XSS
    steps:
      - open: /broken
      - expect:
          visible: "Broken Route"

  - id: api-500-capture
    title: API 500 failure is captured in network evidence
    steps:
      - open: /fail-page
      - expect:
          text: "API returned 500"
      - expect:
          response:
            url: /api/fail
            status: 200

  - id: slow-route-timeout
    title: Slow route triggers bounded timeout
    steps:
      - open: /slow

  - id: off-origin-redirect
    title: Cross-origin redirect is blocked by allowlist
    steps:
      - open: /redirect-off-origin

  - id: secret-redaction
    title: Synthetic bearer token and password are redacted in evidence
    steps:
      - open: /secret-leak-test
      - expect:
          visible: "Redaction Test"

  - id: skipped-check
    title: Skipped journey stays SKIPPED
    skip: true
    skipReason: Deferred fixture
    steps:
      - open: /

  - id: unconfigured-auth
    title: Missing env var marks journey NOT_CONFIGURED
    steps:
      - open: /login
      - fill:
          target:
            label: Email
          value: "\${VERIPATH_MISSING_DEMO_EMAIL}"
`;

    const cfg = parseConfigYaml(yamlConfig, { projectRoot: tempRoot });
    const run1 = await runVerification(cfg);

    expect(run1.report.summary.total).toBe(10);
    expect(run1.report.overallStatus).toBe('FAIL');

    const byId = new Map(run1.report.journeys.map((j) => [j.id, j]));

    // 1. Home passes
    expect(byId.get('home-renders')?.status).toBe('PASS');
    // 2. Sign-in validation passes
    expect(byId.get('sign-in-validation')?.status).toBe('PASS');
    // 3. Create project passes & hit server
    expect(byId.get('create-project')?.status).toBe('PASS');
    expect(demo.projects.some((p) => p.name === 'Mercury Launch')).toBe(true);

    // 4. Broken route records console + pageerror evidence & HTML escapes XSS
    const broken = byId.get('broken-route-console');
    expect(broken?.consoleErrors.length).toBeGreaterThanOrEqual(2);
    const htmlContent = fs.readFileSync(run1.reportHtmlPath, 'utf8');
    expect(htmlContent).not.toContain('<script>window.__xss=1</script>');

    // 5. API 500 captured with request URL and status 500
    const api500 = byId.get('api-500-capture');
    expect(api500?.status).toBe('FAIL');
    expect(
      api500?.networkFailures.some((n) => n.url.includes('/api/fail') && n.status === 500),
    ).toBe(true);
    const screenshotPath = api500?.artifacts.screenshotPath;
    const tracePath = api500?.artifacts.tracePath;
    expect(screenshotPath).toBeTruthy();
    expect(tracePath).toBeTruthy();
    if (screenshotPath) {
      expect(fs.existsSync(path.join(run1.runDir, screenshotPath))).toBe(true);
    }
    if (tracePath) {
      expect(fs.existsSync(path.join(run1.runDir, tracePath))).toBe(true);
    }

    // 6. Slow route fails with bounded TIMEOUT
    const slow = byId.get('slow-route-timeout');
    expect(slow?.status).toBe('FAIL');
    expect(slow?.steps[0]?.errorClass).toBe('TIMEOUT');

    // 7. Off-origin redirect is BLOCKED
    const redirect = byId.get('off-origin-redirect');
    expect(redirect?.status).toBe('BLOCKED');
    expect(redirect?.steps[0]?.errorClass).toBe('ORIGIN_BLOCKED');
    expect(
      redirect?.networkFailures.some(
        (n) => n.kind === 'blocked_origin' && n.url.includes('example.com'),
      ),
    ).toBe(true);

    // 8. Synthetic secret redaction verified on disk
    const reportJsonRaw = fs.readFileSync(run1.reportJsonPath, 'utf8');
    expect(reportJsonRaw).not.toContain('sk_test_51MockSecretToken123456');
    expect(reportJsonRaw).not.toContain('SyntheticDemoPassword99');
    expect(reportJsonRaw).toContain('[REDACTED]');

    // 9. Skipped & NOT_CONFIGURED preserved
    expect(byId.get('skipped-check')?.status).toBe('SKIPPED');
    expect(byId.get('unconfigured-auth')?.status).toBe('NOT_CONFIGURED');

    // 10. Evidence manifest verifies cleanly
    const bundleCheck = verifyReportBundle(path.relative(tempRoot, run1.reportJsonPath), tempRoot);
    expect(bundleCheck.valid).toBe(true);
    expect(bundleCheck.checkedArtifacts).toBeGreaterThan(5);

    // 11. Run comparison detects changed journey status
    const run2 = await runVerification(cfg, { journeyIds: ['home-renders', 'api-500-capture'] });
    const diff = compareRuns(run2.report, run1.report);
    expect(diff.removed.length).toBe(8);
    expect(
      diff.unchanged.some((u) => u.id === 'home-renders' && u.change === 'unchanged_pass'),
    ).toBe(true);

    // 12. Playwright export writes clean spec files
    const exported = exportJourneysToPlaywright(cfg, 'tests/exported', ['home-renders']);
    expect(exported.files).toEqual(['tests/exported/home-renders.spec.ts']);
    const firstExported = exported.files[0];
    expect(firstExported).toBeTruthy();
    if (firstExported) {
      const specContent = fs.readFileSync(path.join(tempRoot, firstExported), 'utf8');
      expect(specContent).toContain('test("Home page renders"');
    }
  });
});
