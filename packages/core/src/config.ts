import crypto from 'node:crypto';
import fs from 'node:fs';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { resolveSafePath } from './path-safety.js';
import { validateSafeRegexPattern } from './regex.js';
import { CONFIG_SCHEMA_VERSION } from './types.js';
import {
  buildAllowedOrigins,
  normalizeBaseUrl,
  normalizeOrigin,
  validateTargetAuthorization,
} from './url-policy.js';

const SelectorObjectSchema = z.union([
  z.strictObject({
    role: z.string().min(1).max(64),
    name: z.string().min(1).max(200).optional(),
    exact: z.boolean().optional(),
  }),
  z.strictObject({
    label: z.string().min(1).max(200),
    exact: z.boolean().optional(),
  }),
  z.strictObject({
    placeholder: z.string().min(1).max(200),
    exact: z.boolean().optional(),
  }),
  z.strictObject({
    text: z.string().min(1).max(200),
    exact: z.boolean().optional(),
  }),
  z.strictObject({
    testId: z.string().min(1).max(200),
  }),
  z.strictObject({
    css: z.string().min(1).max(300),
  }),
]);

export const SelectorSpecSchema = z.union([z.string().min(1).max(300), SelectorObjectSchema]);
export type SelectorSpec = z.infer<typeof SelectorSpecSchema>;

const ExpectSpecSchema = z
  .strictObject({
    url: z.string().min(1).max(500).optional(),
    visible: SelectorSpecSchema.optional(),
    hidden: SelectorSpecSchema.optional(),
    text: z
      .union([
        z.string().min(1).max(500),
        z.strictObject({
          target: SelectorSpecSchema.optional(),
          contains: z.string().min(1).max(500),
        }),
      ])
      .optional(),
    status: z.number().int().min(100).max(599).optional(),
    response: z
      .strictObject({
        url: z.string().min(1).max(500).optional(),
        status: z.number().int().min(100).max(599),
      })
      .optional(),
    noHorizontalOverflow: z.boolean().optional(),
    a11y: z
      .strictObject({
        impacts: z
          .array(z.enum(['critical', 'serious', 'moderate', 'minor']))
          .min(1)
          .max(4)
          .optional(),
        failOnViolation: z.boolean().optional(),
      })
      .optional(),
  })
  .refine(
    (obj) =>
      obj.url !== undefined ||
      obj.visible !== undefined ||
      obj.hidden !== undefined ||
      obj.text !== undefined ||
      obj.status !== undefined ||
      obj.response !== undefined ||
      obj.noHorizontalOverflow !== undefined ||
      obj.a11y !== undefined,
    { message: 'expect step must define at least one assertion field' },
  );

export const JourneyStepSchema = z.union([
  z.strictObject({
    open: z.string().min(1).max(500),
  }),
  z.strictObject({
    click: SelectorSpecSchema,
  }),
  z.strictObject({
    fill: z.strictObject({
      target: SelectorSpecSchema,
      value: z.string().max(2000),
    }),
  }),
  z.strictObject({
    select: z.strictObject({
      target: SelectorSpecSchema,
      value: z.string().max(500),
    }),
  }),
  z.strictObject({
    check: SelectorSpecSchema,
  }),
  z.strictObject({
    uncheck: SelectorSpecSchema,
  }),
  z.strictObject({
    press: z.strictObject({
      target: SelectorSpecSchema.optional(),
      key: z.string().min(1).max(64),
    }),
  }),
  z.strictObject({
    waitFor: z
      .strictObject({
        visible: SelectorSpecSchema.optional(),
        hidden: SelectorSpecSchema.optional(),
        url: z.string().min(1).max(500).optional(),
        timeoutMs: z.number().int().min(100).max(30000).optional(),
      })
      .refine((w) => w.visible !== undefined || w.hidden !== undefined || w.url !== undefined, {
        message: 'waitFor step must define visible, hidden, or url',
      }),
  }),
  z.strictObject({
    expect: ExpectSpecSchema,
  }),
]);

export type JourneyStep = z.infer<typeof JourneyStepSchema>;
export type ExpectSpec = z.infer<typeof ExpectSpecSchema>;

export const ViewportSchema = z.strictObject({
  width: z.number().int().min(200).max(3840),
  height: z.number().int().min(200).max(2160),
});

export const JourneyDefinitionSchema = z.strictObject({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(
      /^[a-z0-9][a-z0-9-_]*$/,
      'Journey id must start with [a-z0-9] and contain only [a-z0-9-_]',
    ),
  title: z.string().min(1).max(200),
  tags: z.array(z.string().min(1).max(40)).max(20).optional(),
  required: z.boolean().optional(),
  skip: z.boolean().optional(),
  skipReason: z.string().max(200).optional(),
  viewport: z.string().min(1).max(40).optional(),
  destructive: z.boolean().optional(),
  steps: z.array(JourneyStepSchema).min(1).max(100),
});

export type JourneyDefinition = z.infer<typeof JourneyDefinitionSchema>;

const ProfileSchema = z.strictObject({
  journeys: z.array(z.string().min(1).max(64)).min(1).max(200),
  viewport: z.string().min(1).max(40).optional(),
  tags: z.array(z.string().min(1).max(40)).max(20).optional(),
});

const LocalServerSchema = z.strictObject({
  command: z.string().min(1).max(300),
  url: z.string().min(1).max(300),
  timeoutMs: z.number().int().min(1000).max(120000).optional(),
  cwd: z.string().min(1).max(200).optional(),
});

export const VeripathConfigSchema = z
  .strictObject({
    version: z.literal(CONFIG_SCHEMA_VERSION, {
      error: `Unsupported config schema version (expected version: ${CONFIG_SCHEMA_VERSION})`,
    }),
    project: z.strictObject({
      name: z.string().min(1).max(100),
      baseUrl: z.string().min(1).max(500),
      allowedOrigins: z.array(z.string().min(1).max(300)).max(20).optional(),
      allowRemoteTarget: z.boolean().optional(),
      authorizedTargetAcknowledgement: z.boolean().optional(),
      localServer: LocalServerSchema.optional(),
    }),
    browser: z
      .strictObject({
        engines: z
          .array(z.enum(['chromium', 'firefox', 'webkit']))
          .min(1)
          .max(3)
          .optional(),
        defaultTimeoutMs: z.number().int().min(500).max(60000).optional(),
        actionTimeoutMs: z.number().int().min(500).max(30000).optional(),
        headless: z.boolean().optional(),
        storageStatePath: z.string().min(1).max(300).optional(),
        viewports: z.record(z.string().min(1).max(40), ViewportSchema).optional(),
      })
      .optional(),
    profiles: z.record(z.string().min(1).max(64), ProfileSchema).optional(),
    journeys: z.array(JourneyDefinitionSchema).min(1).max(200),
    limits: z
      .strictObject({
        maxRunDurationMs: z.number().int().min(5000).max(1800000).optional(),
        maxJourneys: z.number().int().min(1).max(200).optional(),
        maxStepsPerJourney: z.number().int().min(1).max(200).optional(),
        maxScreenshots: z.number().int().min(1).max(500).optional(),
        maxLogEntries: z.number().int().min(10).max(5000).optional(),
        maxTraceBytes: z.number().int().min(1024).max(104857600).optional(),
      })
      .optional(),
    report: z
      .strictObject({
        outputDirectory: z.string().min(1).max(300).optional(),
        saveTraceOnFailure: z.boolean().optional(),
        screenshotOnFailure: z.boolean().optional(),
        screenshotEachStep: z.boolean().optional(),
        captureConsole: z.boolean().optional(),
        captureNetworkFailures: z.boolean().optional(),
        redact: z.array(z.string().min(1).max(256)).max(50).optional(),
      })
      .optional(),
  })
  .superRefine((cfg, ctx) => {
    // 1. Validate unique journey IDs
    const journeyIds = new Set<string>();
    for (let i = 0; i < cfg.journeys.length; i++) {
      const journey = cfg.journeys[i];
      if (!journey) continue;
      if (journeyIds.has(journey.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['journeys', i, 'id'],
          message: `Duplicate journey id "${journey.id}"`,
        });
      }
      journeyIds.add(journey.id);
    }

    // 2. Validate baseUrl, allowedOrigins, and target authorization
    try {
      const normalizedBase = normalizeBaseUrl(cfg.project.baseUrl);
      const origins = buildAllowedOrigins(normalizedBase, cfg.project.allowedOrigins);
      validateTargetAuthorization(
        origins,
        cfg.project.allowRemoteTarget ?? false,
        cfg.project.authorizedTargetAcknowledgement ?? false,
      );
      if (cfg.project.allowedOrigins) {
        for (const origin of cfg.project.allowedOrigins) {
          normalizeOrigin(origin);
        }
      }
    } catch (err) {
      ctx.addIssue({
        code: 'custom',
        path: ['project', 'baseUrl'],
        message: err instanceof Error ? err.message : String(err),
      });
    }

    // 3. Validate profiles reference existing journey IDs and viewports
    const viewports = cfg.browser?.viewports ?? {
      desktop: { width: 1440, height: 900 },
      mobile: { width: 390, height: 844 },
    };

    for (let i = 0; i < cfg.journeys.length; i++) {
      const journey = cfg.journeys[i];
      if (!journey) continue;
      if (journey.viewport && !(journey.viewport in viewports)) {
        ctx.addIssue({
          code: 'custom',
          path: ['journeys', i, 'viewport'],
          message: `Journey "${journey.id}" references undefined viewport "${journey.viewport}"`,
        });
      }
    }

    if (cfg.profiles) {
      for (const [profileName, profile] of Object.entries(cfg.profiles)) {
        for (const jId of profile.journeys) {
          if (!journeyIds.has(jId)) {
            ctx.addIssue({
              code: 'custom',
              path: ['profiles', profileName, 'journeys'],
              message: `Profile "${profileName}" references unknown journey "${jId}"`,
            });
          }
        }
        if (profile.viewport && !(profile.viewport in viewports)) {
          ctx.addIssue({
            code: 'custom',
            path: ['profiles', profileName, 'viewport'],
            message: `Profile "${profileName}" references undefined viewport "${profile.viewport}"`,
          });
        }
      }
    }

    // 4. Validate redact regex patterns safely
    if (cfg.report?.redact) {
      for (let i = 0; i < cfg.report.redact.length; i++) {
        const pattern = cfg.report.redact[i];
        if (!pattern) continue;
        const result = validateSafeRegexPattern(pattern);
        if (!result.valid) {
          ctx.addIssue({
            code: 'custom',
            path: ['report', 'redact', i],
            message: result.error ?? `Invalid regex pattern: ${pattern}`,
          });
        }
      }
    }
  });

export type VeripathConfigInput = z.input<typeof VeripathConfigSchema>;
export type RawVeripathConfig = z.output<typeof VeripathConfigSchema>;

export interface NormalizedVeripathConfig {
  version: 1;
  projectRoot: string;
  configPath: string;
  configHash: string;
  project: {
    name: string;
    baseUrl: string;
    targetOrigin: string;
    allowedOrigins: string[];
    allowRemoteTarget: boolean;
    authorizedTargetAcknowledgement: boolean;
    localServer?: {
      command: string;
      url: string;
      timeoutMs: number;
      cwd: string;
    };
  };
  browser: {
    engines: Array<'chromium' | 'firefox' | 'webkit'>;
    defaultTimeoutMs: number;
    actionTimeoutMs: number;
    headless: boolean;
    storageStatePath?: string;
    viewports: Record<string, { width: number; height: number }>;
  };
  profiles: Record<
    string,
    {
      journeys: string[];
      viewport?: string;
      tags: string[];
    }
  >;
  journeys: Array<
    JourneyDefinition & {
      tags: string[];
      required: boolean;
      skip: boolean;
      destructive: boolean;
    }
  >;
  limits: {
    maxRunDurationMs: number;
    maxJourneys: number;
    maxStepsPerJourney: number;
    maxScreenshots: number;
    maxLogEntries: number;
    maxTraceBytes: number;
  };
  report: {
    outputDirectory: string;
    outputDirectoryRelative: string;
    saveTraceOnFailure: boolean;
    screenshotOnFailure: boolean;
    screenshotEachStep: boolean;
    captureConsole: boolean;
    captureNetworkFailures: boolean;
    redact: string[];
  };
}

export class ConfigValidationError extends Error {
  constructor(
    message: string,
    public readonly issues: string[] = [],
  ) {
    super(message);
    this.name = 'ConfigValidationError';
  }
}

export function hashConfigString(rawYaml: string): string {
  return crypto.createHash('sha256').update(rawYaml, 'utf8').digest('hex').slice(0, 16);
}

export function parseConfigYaml(
  rawYaml: string,
  options: { projectRoot: string; configPath?: string; overrideBaseUrl?: string } = {
    projectRoot: process.cwd(),
  },
): NormalizedVeripathConfig {
  let parsedYaml: unknown;
  try {
    parsedYaml = parseYaml(rawYaml);
  } catch (err) {
    throw new ConfigValidationError(
      `Failed to parse YAML config: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!parsedYaml || typeof parsedYaml !== 'object') {
    throw new ConfigValidationError('Config YAML must be a non-empty mapping object');
  }

  const parsed = VeripathConfigSchema.safeParse(parsedYaml);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.length > 0 ? issue.path.join('.') : 'root'}: ${issue.message}`,
    );
    throw new ConfigValidationError(
      `Invalid VeriPath configuration:\n- ${issues.join('\n- ')}`,
      issues,
    );
  }

  const raw = parsed.data;
  const projectRoot = options.projectRoot;
  const configPath = options.configPath ?? resolveSafePath(projectRoot, 'veripath.config.yml');

  const effectiveBaseUrl = normalizeBaseUrl(options.overrideBaseUrl ?? raw.project.baseUrl);
  const targetOrigin = normalizeOrigin(effectiveBaseUrl);
  const allowedOrigins = buildAllowedOrigins(effectiveBaseUrl, raw.project.allowedOrigins);

  validateTargetAuthorization(
    allowedOrigins,
    raw.project.allowRemoteTarget ?? false,
    raw.project.authorizedTargetAcknowledgement ?? false,
  );

  const outputDirectoryRelative = raw.report?.outputDirectory ?? '.veripath/runs';
  const outputDirectory = resolveSafePath(projectRoot, outputDirectoryRelative);

  let storageStatePath: string | undefined;
  if (raw.browser?.storageStatePath) {
    storageStatePath = resolveSafePath(projectRoot, raw.browser.storageStatePath);
  }

  let localServer: NormalizedVeripathConfig['project']['localServer'];
  if (raw.project.localServer) {
    const serverCwd = raw.project.localServer.cwd
      ? resolveSafePath(projectRoot, raw.project.localServer.cwd)
      : projectRoot;
    localServer = {
      command: raw.project.localServer.command,
      url: normalizeBaseUrl(raw.project.localServer.url),
      timeoutMs: raw.project.localServer.timeoutMs ?? 30000,
      cwd: serverCwd,
    };
  }

  const defaultViewports = {
    desktop: { width: 1440, height: 900 },
    mobile: { width: 390, height: 844 },
  };

  return {
    version: raw.version,
    projectRoot,
    configPath,
    configHash: hashConfigString(rawYaml),
    project: {
      name: raw.project.name,
      baseUrl: effectiveBaseUrl,
      targetOrigin,
      allowedOrigins,
      allowRemoteTarget: raw.project.allowRemoteTarget ?? false,
      authorizedTargetAcknowledgement: raw.project.authorizedTargetAcknowledgement ?? false,
      localServer,
    },
    browser: {
      engines: raw.browser?.engines ?? ['chromium'],
      defaultTimeoutMs: raw.browser?.defaultTimeoutMs ?? 8000,
      actionTimeoutMs: raw.browser?.actionTimeoutMs ?? 5000,
      headless: raw.browser?.headless ?? true,
      storageStatePath,
      viewports: raw.browser?.viewports ?? defaultViewports,
    },
    profiles: Object.fromEntries(
      Object.entries(raw.profiles ?? {}).map(([k, v]) => [
        k,
        {
          journeys: v.journeys,
          viewport: v.viewport,
          tags: v.tags ?? [],
        },
      ]),
    ),
    journeys: raw.journeys.map((j) => ({
      ...j,
      tags: j.tags ?? [],
      required: j.required ?? true,
      skip: j.skip ?? false,
      destructive: j.destructive ?? false,
    })),
    limits: {
      maxRunDurationMs: raw.limits?.maxRunDurationMs ?? 300000,
      maxJourneys: raw.limits?.maxJourneys ?? 100,
      maxStepsPerJourney: raw.limits?.maxStepsPerJourney ?? 100,
      maxScreenshots: raw.limits?.maxScreenshots ?? 200,
      maxLogEntries: raw.limits?.maxLogEntries ?? 500,
      maxTraceBytes: raw.limits?.maxTraceBytes ?? 50 * 1024 * 1024,
    },
    report: {
      outputDirectory,
      outputDirectoryRelative,
      saveTraceOnFailure: raw.report?.saveTraceOnFailure ?? true,
      screenshotOnFailure: raw.report?.screenshotOnFailure ?? true,
      screenshotEachStep: raw.report?.screenshotEachStep ?? false,
      captureConsole: raw.report?.captureConsole ?? true,
      captureNetworkFailures: raw.report?.captureNetworkFailures ?? true,
      redact: raw.report?.redact ?? [
        '(?i)authorization',
        '(?i)cookie',
        '(?i)token',
        '(?i)password',
      ],
    },
  };
}

export function loadConfigFile(
  projectRoot: string,
  configFile = 'veripath.config.yml',
  overrideBaseUrl?: string,
): NormalizedVeripathConfig {
  const safePath = resolveSafePath(projectRoot, configFile);
  if (!fs.existsSync(safePath)) {
    throw new ConfigValidationError(`Config file not found: ${safePath}`);
  }
  const rawYaml = fs.readFileSync(safePath, 'utf8');
  return parseConfigYaml(rawYaml, {
    projectRoot,
    configPath: safePath,
    overrideBaseUrl,
  });
}
