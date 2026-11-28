import path from 'node:path';
import { compareRuns, loadConfigFile, VERIPATH_VERSION } from '@veripath/core';
import { discoverProject } from '@veripath/discovery';
import { readReportFromRunDir, resolveRunDirectory, verifyReportBundle } from '@veripath/evidence';
import { startVeripathMcpStdioServer } from '@veripath/mcp';
import { renderHtmlReport, renderMarkdownReport, renderTerminalReport } from '@veripath/reporter';
import { exportJourneysToPlaywright, runDoctor, runVerification } from '@veripath/runner';
import { Command } from 'commander';
import { runInit } from './commands/init.js';
import { startReviewedLocalServer } from './commands/server-helper.js';

export function createCliProgram(): Command {
  const program = new Command();

  program
    .name('veripath')
    .description(
      'Local-first, journey-based browser verification workbench for AI-assisted and human-built web apps',
    )
    .version(VERIPATH_VERSION);

  program
    .command('init')
    .description('Initialize starter veripath.config.yml and update .gitignore')
    .option('-c, --config <path>', 'Config file path', 'veripath.config.yml')
    .option('--url <baseUrl>', 'Starter baseUrl', 'http://127.0.0.1:3000')
    .option('--force', 'Overwrite existing config file', false)
    .action((opts: { config: string; url: string; force: boolean }) => {
      const root = process.cwd();
      const res = runInit(root, {
        configFile: opts.config,
        force: opts.force,
        baseUrl: opts.url,
      });
      if (res.createdConfig) {
        console.log(`Created ${path.relative(root, res.configPath) || opts.config}`);
      } else {
        console.log(
          `Config already exists at ${path.relative(root, res.configPath)} (use --force to overwrite)`,
        );
      }
      if (res.updatedGitignore) {
        console.log('Updated .gitignore with .veripath/ and *.storage-state.json');
      }
    });

  program
    .command('doctor')
    .description('Check Node.js runtime, config validity, and Playwright Chromium installation')
    .option('-c, --config <path>', 'Config file path', 'veripath.config.yml')
    .option('--json', 'Output JSON', false)
    .action(async (opts: { config: string; json: boolean }) => {
      const result = await runDoctor(process.cwd(), opts.config);
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`VeriPath v${result.veripathVersion}`);
        console.log(
          `Node: ${result.nodeVersion} (${result.nodeSupported ? 'OK' : 'UNSUPPORTED - require >=20'})`,
        );
        console.log(
          `Chromium: ${result.browser.installed ? `OK (${result.browser.executablePath})` : 'MISSING (run: npx playwright install chromium)'}`,
        );
        if (result.config.found) {
          console.log(
            `Config: ${result.config.valid ? `OK (${result.config.projectName}, ${result.config.journeyCount} journeys)` : `INVALID — ${result.config.error}`}`,
          );
        } else {
          console.log('Config: not found (run: veripath init)');
        }
      }
      if (!result.ok) {
        process.exitCode = 1;
      }
    });

  program
    .command('discover')
    .description('Read-only static scan of framework signals, routes, and forms')
    .option('--json', 'Output JSON', false)
    .action((opts: { json: boolean }) => {
      const result = discoverProject(process.cwd());
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      console.log('VeriPath Discovery (read-only, advisory)');
      console.log(`Package manager: ${result.packageManager}`);
      console.log(
        `Frameworks: ${result.frameworks.length > 0 ? result.frameworks.map((f) => `${f.name} [${f.confidence}]`).join(', ') : 'none detected'}`,
      );
      console.log(`Routes (${result.routes.length}):`);
      for (const r of result.routes) {
        console.log(`  ${r.path.padEnd(24, ' ')} [${r.confidence}] ${r.sourceFile} — ${r.reason}`);
      }
      console.log(`Forms (${result.forms.length}):`);
      for (const f of result.forms) {
        console.log(
          `  ${f.sourceFile} [${f.confidence}] email=${f.hasEmailField} password=${f.hasPasswordField}`,
        );
      }
      console.log(`\nNote: ${result.disclaimer}`);
    });

  program
    .command('run')
    .description('Run configured user journeys in Chromium and write an evidence bundle')
    .option('-c, --config <path>', 'Config file path', 'veripath.config.yml')
    .option('--url <baseUrl>', 'Override target baseUrl')
    .option('--journey <ids...>', 'Run only specified journey ID(s)')
    .option('--profile <name>', 'Run journeys from a named profile')
    .option('--headed', 'Run browser in headed mode', false)
    .option(
      '--allow-server-command',
      'Start reviewed project.localServer.command if configured',
      false,
    )
    .option(
      '--allow-destructive',
      'Allow journeys marked destructive against non-local targets',
      false,
    )
    .option('--json', 'Output full JSON report', false)
    .action(
      async (opts: {
        config: string;
        url?: string;
        journey?: string[];
        profile?: string;
        headed: boolean;
        allowServerCommand: boolean;
        allowDestructive: boolean;
        json: boolean;
      }) => {
        const root = process.cwd();
        const cfg = loadConfigFile(root, opts.config, opts.url);

        let startedServer: Awaited<ReturnType<typeof startReviewedLocalServer>> | null = null;
        if (opts.allowServerCommand && cfg.project.localServer) {
          startedServer = await startReviewedLocalServer(cfg.project.localServer);
        }

        try {
          const output = await runVerification(cfg, {
            journeyIds: opts.journey,
            profile: opts.profile,
            headless: opts.headed ? false : undefined,
            allowDestructive: opts.allowDestructive,
          });

          if (opts.json) {
            console.log(JSON.stringify(output.report, null, 2));
          } else {
            const relRunDir = path.relative(root, output.runDir).replace(/\\/g, '/');
            console.log(renderTerminalReport(output.report, relRunDir));
          }

          if (
            output.report.summary.requiredFailedOrBlocked > 0 ||
            output.report.overallStatus === 'FAIL' ||
            output.report.overallStatus === 'BLOCKED'
          ) {
            process.exitCode = 1;
          }
        } finally {
          if (startedServer) {
            await startedServer.stop();
          }
        }
      },
    );

  program
    .command('report')
    .description('Display a stored verification report in terminal, HTML, Markdown, or JSON format')
    .option('-c, --config <path>', 'Config file path', 'veripath.config.yml')
    .option('--latest', 'Show the latest run', false)
    .option('--run <runId>', 'Specific run ID')
    .option('--format <fmt>', 'Output format: text | json | markdown | html', 'text')
    .action((opts: { config: string; latest: boolean; run?: string; format: string }) => {
      const root = process.cwd();
      const cfg = loadConfigFile(root, opts.config);
      const selector = opts.run ?? (opts.latest ? 'latest' : 'latest');
      const resolved = resolveRunDirectory(cfg.report.outputDirectory, selector);
      if (!resolved) {
        console.error(`No run found for "${selector}"`);
        process.exitCode = 1;
        return;
      }

      const report = readReportFromRunDir(resolved.runDir);
      const relRunDir = path.relative(root, resolved.runDir).replace(/\\/g, '/');

      switch (opts.format) {
        case 'json':
          console.log(JSON.stringify(report, null, 2));
          break;
        case 'markdown':
        case 'md':
          console.log(renderMarkdownReport(report));
          break;
        case 'html':
          console.log(renderHtmlReport(report));
          break;
        default:
          console.log(renderTerminalReport(report, relRunDir));
          break;
      }
    });

  program
    .command('compare')
    .description('Compare two stored verification runs and highlight regressions or fixes')
    .option('-c, --config <path>', 'Config file path', 'veripath.config.yml')
    .option('--latest', 'Use latest run as current', false)
    .option('--previous', 'Use previous run as baseline', false)
    .option('--current <runId>', 'Current run ID')
    .option('--baseline <runId>', 'Baseline run ID')
    .option('--fail-on-regression', 'Exit non-zero if any journey regressed', false)
    .option('--json', 'Output JSON', false)
    .action(
      (opts: {
        config: string;
        latest: boolean;
        previous: boolean;
        current?: string;
        baseline?: string;
        failOnRegression: boolean;
        json: boolean;
      }) => {
        const cfg = loadConfigFile(process.cwd(), opts.config);
        const currSel = opts.current ?? 'latest';
        const prevSel = opts.baseline ?? 'previous';
        const currDir = resolveRunDirectory(cfg.report.outputDirectory, currSel);
        const prevDir = resolveRunDirectory(cfg.report.outputDirectory, prevSel);

        if (!currDir || !prevDir) {
          console.error('Could not resolve two runs to compare.');
          process.exitCode = 1;
          return;
        }

        const curr = readReportFromRunDir(currDir.runDir);
        const prev = readReportFromRunDir(prevDir.runDir);
        const diff = compareRuns(curr, prev);

        if (opts.json) {
          console.log(JSON.stringify(diff, null, 2));
        } else {
          console.log(`Compare: ${diff.previousRunId} -> ${diff.currentRunId}`);
          for (const w of diff.warnings) {
            console.log(`WARNING: ${w}`);
          }
          console.log(
            `Regressions: ${diff.regressions.length} | Fixes: ${diff.fixes.length} | Unchanged: ${diff.unchanged.length} | Added: ${diff.added.length} | Removed: ${diff.removed.length}`,
          );
          for (const r of diff.regressions) {
            console.log(`  REGRESSED: ${r.id} (${r.previousStatus} -> ${r.currentStatus})`);
          }
          for (const f of diff.fixes) {
            console.log(`  FIXED:     ${f.id} (${f.previousStatus} -> ${f.currentStatus})`);
          }
        }

        if (opts.failOnRegression && diff.regressions.length > 0) {
          process.exitCode = 1;
        }
      },
    );

  program
    .command('verify-report <reportJsonPath>')
    .description('Verify report schema and SHA-256 digests of all evidence bundle artifacts')
    .option('--json', 'Output JSON', false)
    .action((reportJsonPath: string, opts: { json: boolean }) => {
      const result = verifyReportBundle(reportJsonPath, process.cwd());
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
      } else if (result.valid) {
        console.log(
          `VERIFIED run ${result.runId} (${result.checkedArtifacts} artifact(s) matched SHA-256 manifest).`,
        );
      } else {
        console.error(`FAILED verification for ${result.runId}:`);
        for (const err of result.errors) {
          console.error(`  - ${err}`);
        }
      }
      if (!result.valid) {
        process.exitCode = 1;
      }
    });

  program
    .command('export')
    .description('Export configured journeys to standalone Playwright test files')
    .option('-c, --config <path>', 'Config file path', 'veripath.config.yml')
    .option('--format <fmt>', 'Export format (playwright)', 'playwright')
    .option('--out <dir>', 'Output directory', 'tests/veripath')
    .option('--journey <ids...>', 'Only export specific journey ID(s)')
    .action((opts: { config: string; format: string; out: string; journey?: string[] }) => {
      if (opts.format !== 'playwright') {
        console.error(`Unsupported export format "${opts.format}". Supported: playwright`);
        process.exitCode = 1;
        return;
      }
      const cfg = loadConfigFile(process.cwd(), opts.config);
      const res = exportJourneysToPlaywright(cfg, opts.out, opts.journey);
      console.log(`Exported ${res.files.length} Playwright test(s):`);
      for (const file of res.files) {
        console.log(`  ${file}`);
      }
    });

  program
    .command('mcp')
    .description('Start the VeriPath stdio MCP server for coding agents')
    .option('-c, --config <path>', 'Config file path', 'veripath.config.yml')
    .action(async (opts: { config: string }) => {
      await startVeripathMcpStdioServer(process.cwd(), opts.config);
    });

  return program;
}
