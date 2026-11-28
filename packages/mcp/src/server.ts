import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  compareRuns,
  DEFAULT_ASSURANCE_NOTE,
  loadConfigFile,
  redactText,
  VERIPATH_VERSION,
} from '@veripath/core';
import { discoverProject } from '@veripath/discovery';
import { readReportFromRunDir, resolveRunDirectory } from '@veripath/evidence';
import { exportJourneysToPlaywright, runDoctor, runVerification } from '@veripath/runner';
import * as z from 'zod/v4';

export interface McpServerOptions {
  projectRoot: string;
  configFile?: string;
}

const MAX_TEXT_CHARS = 8000;

function truncateText(text: string): string {
  if (text.length <= MAX_TEXT_CHARS) return text;
  return `${text.slice(0, MAX_TEXT_CHARS)}\n... [truncated]`;
}

function jsonToolResponse(summary: string, data: unknown) {
  const payload = truncateText(JSON.stringify(data, null, 2));
  return {
    content: [
      {
        type: 'text' as const,
        text: `${summary}\n\n${payload}`,
      },
    ],
  };
}

export function createVeripathMcpServer(options: McpServerOptions): McpServer {
  const projectRoot = options.projectRoot;
  const configFile = options.configFile ?? 'veripath.config.yml';

  const server = new McpServer({
    name: 'veripath',
    version: VERIPATH_VERSION,
  });

  server.registerTool(
    'veripath_doctor',
    {
      title: 'VeriPath Doctor',
      description:
        'Read-only check of Node.js runtime, VeriPath configuration validity, and Playwright Chromium installation.',
      inputSchema: z.object({}),
    },
    async () => {
      const result = await runDoctor(projectRoot, configFile);
      return jsonToolResponse(
        result.ok
          ? `VeriPath environment is ready (Node ${result.nodeVersion}, Chromium installed).`
          : `VeriPath environment check found issues (browserInstalled=${result.browser.installed}, configValid=${result.config.valid}).`,
        result,
      );
    },
  );

  server.registerTool(
    'veripath_discover',
    {
      title: 'VeriPath Discover',
      description:
        'Read-only static scan of the repository for framework hints, route files, and HTML/JSX forms. Results are advisory only.',
      inputSchema: z.object({}),
    },
    async () => {
      const discovery = discoverProject(projectRoot);
      return jsonToolResponse(
        `Advisory discovery found ${discovery.routes.length} route hint(s) and ${discovery.forms.length} form hint(s) (${discovery.frameworks.map((f) => f.name).join(', ') || 'no framework detected'}).`,
        discovery,
      );
    },
  );

  server.registerTool(
    'veripath_list_journeys',
    {
      title: 'VeriPath List Journeys',
      description:
        'List configured user journeys and profiles from veripath.config.yml without executing anything.',
      inputSchema: z.object({}),
    },
    async () => {
      const cfg = loadConfigFile(projectRoot, configFile);
      const data = {
        projectName: cfg.project.name,
        targetOrigin: cfg.project.targetOrigin,
        allowedOrigins: cfg.project.allowedOrigins,
        profiles: cfg.profiles,
        journeys: cfg.journeys.map((j) => ({
          id: j.id,
          title: j.title,
          tags: j.tags,
          required: j.required,
          skip: j.skip,
          stepCount: j.steps.length,
        })),
      };
      return jsonToolResponse(
        `Found ${data.journeys.length} configured journey(s) for ${cfg.project.name}.`,
        data,
      );
    },
  );

  server.registerTool(
    'veripath_run_journey',
    {
      title: 'VeriPath Run Journey',
      description:
        'Execute a single configured VeriPath journey against the configured target origin (or an explicitly allowed override URL). Does not prove the app is bug-free or secure.',
      inputSchema: z.object({
        journeyId: z.string().min(1).max(64).describe('Configured journey ID to run'),
        overrideBaseUrl: z
          .string()
          .url()
          .optional()
          .describe(
            'Optional target base URL (subject to origin allowlist and remote authorization rules)',
          ),
      }),
    },
    async ({ journeyId, overrideBaseUrl }) => {
      const cfg = loadConfigFile(projectRoot, configFile, overrideBaseUrl);
      const output = await runVerification(cfg, { journeyIds: [journeyId] });
      const j = output.report.journeys[0];
      return jsonToolResponse(
        j
          ? `Journey "${j.id}" finished with status ${j.status} in ${j.durationMs}ms (runId=${output.report.runId}). ${DEFAULT_ASSURANCE_NOTE}`
          : `Run ${output.report.runId} finished with overall status ${output.report.overallStatus}.`,
        {
          runId: output.report.runId,
          overallStatus: output.report.overallStatus,
          assuranceNote: output.report.assuranceNote,
          summary: output.report.summary,
          journey: j,
        },
      );
    },
  );

  server.registerTool(
    'veripath_run_smoke',
    {
      title: 'VeriPath Run Smoke Profile',
      description:
        'Execute a named profile configured in veripath.config.yml. Does not execute arbitrary commands or prove the app is bug-free.',
      inputSchema: z.object({
        profile: z.string().min(1).max(64).describe('Profile name defined in veripath.config.yml'),
        overrideBaseUrl: z.string().url().optional(),
      }),
    },
    async ({ profile, overrideBaseUrl }) => {
      const cfg = loadConfigFile(projectRoot, configFile, overrideBaseUrl);
      const output = await runVerification(cfg, { profile });
      const { summary, overallStatus, runId } = output.report;
      return jsonToolResponse(
        `Profile "${profile}" run ${runId} finished with ${overallStatus}: ${summary.passed} passed, ${summary.failed} failed, ${summary.blocked} blocked, ${summary.skipped} skipped, ${summary.notConfigured} not configured.`,
        {
          runId,
          overallStatus,
          targetOrigin: output.report.targetOrigin,
          assuranceNote: output.report.assuranceNote,
          summary,
          journeys: output.report.journeys.map((j) => ({
            id: j.id,
            title: j.title,
            status: j.status,
            durationMs: j.durationMs,
            failure: j.failure
              ? {
                  stepIndex: j.failure.stepIndex,
                  expected: j.failure.expected,
                  observed: j.failure.observed,
                }
              : undefined,
          })),
        },
      );
    },
  );

  server.registerTool(
    'veripath_get_run',
    {
      title: 'VeriPath Get Run',
      description: 'Read a stored verification run summary by runId (defaults to "latest").',
      inputSchema: z.object({
        runId: z.string().min(1).max(64).optional().describe('Run ID or "latest"'),
      }),
    },
    async ({ runId }) => {
      const cfg = loadConfigFile(projectRoot, configFile);
      const resolved = resolveRunDirectory(cfg.report.outputDirectory, runId ?? 'latest');
      if (!resolved) {
        return jsonToolResponse(`No stored run found for selector "${runId ?? 'latest'}".`, {
          found: false,
        });
      }
      const report = readReportFromRunDir(resolved.runDir);
      return jsonToolResponse(
        `Run ${report.runId}: ${report.overallStatus} (${report.summary.passed}/${report.summary.total} passed).`,
        {
          runId: report.runId,
          overallStatus: report.overallStatus,
          targetOrigin: report.targetOrigin,
          git: report.git,
          summary: report.summary,
          journeys: report.journeys.map((j) => ({
            id: j.id,
            title: j.title,
            status: j.status,
            durationMs: j.durationMs,
          })),
        },
      );
    },
  );

  server.registerTool(
    'veripath_get_failure',
    {
      title: 'VeriPath Get Failure Evidence',
      description:
        'Return redacted, bounded failure evidence (step failure, console errors, network failures, artifact paths) for a journey in a run.',
      inputSchema: z.object({
        journeyId: z.string().min(1).max(64),
        runId: z.string().min(1).max(64).optional(),
        offset: z.number().int().min(0).max(1000).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    async ({ journeyId, runId, offset = 0, limit = 20 }) => {
      const cfg = loadConfigFile(projectRoot, configFile);
      const resolved = resolveRunDirectory(cfg.report.outputDirectory, runId ?? 'latest');
      if (!resolved) {
        return jsonToolResponse(`No stored run found for "${runId ?? 'latest'}".`, {
          found: false,
        });
      }
      const report = readReportFromRunDir(resolved.runDir);
      const journey = report.journeys.find((j) => j.id === journeyId);
      if (!journey) {
        return jsonToolResponse(`Journey "${journeyId}" not found in run ${report.runId}.`, {
          found: false,
        });
      }
      const redactionOpts = { customPatterns: cfg.report.redact };
      const consoleSlice = journey.consoleErrors
        .slice(offset, offset + limit)
        .map((c) => ({ ...c, text: redactText(c.text, redactionOpts) }));
      const networkSlice = journey.networkFailures
        .slice(offset, offset + limit)
        .map((n) => ({ ...n, url: redactText(n.url, redactionOpts) }));

      return jsonToolResponse(
        `Evidence for "${journey.id}" (${journey.status}) in run ${report.runId}.`,
        {
          runId: report.runId,
          journeyId: journey.id,
          status: journey.status,
          failure: journey.failure,
          artifacts: journey.artifacts,
          paging: {
            offset,
            limit,
            totalConsoleErrors: journey.consoleErrors.length,
            totalNetworkFailures: journey.networkFailures.length,
          },
          consoleErrors: consoleSlice,
          networkFailures: networkSlice,
        },
      );
    },
  );

  server.registerTool(
    'veripath_compare_runs',
    {
      title: 'VeriPath Compare Runs',
      description: 'Compare two stored verification runs (defaults to latest vs previous).',
      inputSchema: z.object({
        currentRunId: z.string().min(1).max(64).optional(),
        previousRunId: z.string().min(1).max(64).optional(),
      }),
    },
    async ({ currentRunId, previousRunId }) => {
      const cfg = loadConfigFile(projectRoot, configFile);
      const currDir = resolveRunDirectory(cfg.report.outputDirectory, currentRunId ?? 'latest');
      const prevDir = resolveRunDirectory(cfg.report.outputDirectory, previousRunId ?? 'previous');
      if (!currDir || !prevDir) {
        return jsonToolResponse('Need at least two stored runs to compare.', { found: false });
      }
      const curr = readReportFromRunDir(currDir.runDir);
      const prev = readReportFromRunDir(prevDir.runDir);
      const comparison = compareRuns(curr, prev);
      return jsonToolResponse(
        `Comparison ${prev.runId} -> ${curr.runId}: ${comparison.regressions.length} regression(s), ${comparison.fixes.length} fix(es).`,
        comparison,
      );
    },
  );

  server.registerTool(
    'veripath_export_playwright',
    {
      title: 'VeriPath Export Playwright Tests',
      description:
        'Export configured VeriPath journeys as ordinary Playwright .spec.ts test files under a safe repository directory. Requires explicit confirmWrite=true.',
      inputSchema: z.object({
        outDir: z.string().min(1).max(200).default('tests/veripath'),
        journeyIds: z.array(z.string().min(1).max(64)).max(100).optional(),
        confirmWrite: z.boolean().describe('Must be true to write exported test files'),
      }),
    },
    async ({ outDir, journeyIds, confirmWrite }) => {
      if (!confirmWrite) {
        return jsonToolResponse('Export aborted: confirmWrite must be true after user approval.', {
          exported: false,
          reason: 'confirmWrite_required',
        });
      }
      const cfg = loadConfigFile(projectRoot, configFile);
      const exported = exportJourneysToPlaywright(cfg, outDir, journeyIds);
      return jsonToolResponse(
        `Exported ${exported.files.length} Playwright spec file(s) to ${outDir}.`,
        exported,
      );
    },
  );

  return server;
}

export async function startVeripathMcpStdioServer(
  projectRoot = process.cwd(),
  configFile = 'veripath.config.yml',
): Promise<void> {
  const server = createVeripathMcpServer({ projectRoot, configFile });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`VeriPath MCP stdio server connected (root: ${projectRoot})`);
}
