import fs from 'node:fs';
import path from 'node:path';
import { resolveSafePath } from '@veripath/core';

export interface InitResult {
  createdConfig: boolean;
  configPath: string;
  updatedGitignore: boolean;
}

function detectProjectName(projectRoot: string): string {
  const pkgPath = path.join(projectRoot, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string };
      if (pkg.name && typeof pkg.name === 'string') {
        return pkg.name.replace(/[^a-zA-Z0-9._-]/g, '-');
      }
    } catch {
      // ignore
    }
  }
  return path.basename(projectRoot) || 'web-app';
}

export function buildStarterConfigYaml(
  projectName: string,
  baseUrl = 'http://127.0.0.1:3000',
): string {
  return `version: 1
project:
  name: ${projectName}
  baseUrl: ${baseUrl}
  allowedOrigins:
    - ${baseUrl}

browser:
  engines: [chromium]
  defaultTimeoutMs: 8000
  actionTimeoutMs: 5000
  viewports:
    desktop: { width: 1440, height: 900 }
    mobile: { width: 390, height: 844 }

profiles:
  quick:
    journeys: [home-renders, responsive-home]

journeys:
  - id: home-renders
    title: Home page renders
    tags: [smoke, public]
    steps:
      - open: /
      - expect:
          url: "/"
      - expect:
          visible: "main"

  - id: responsive-home
    title: Home page renders without mobile horizontal overflow
    tags: [smoke, responsive]
    viewport: mobile
    steps:
      - open: /
      - expect:
          visible: "main"
      - expect:
          noHorizontalOverflow: true

report:
  outputDirectory: .veripath/runs
  saveTraceOnFailure: true
  screenshotOnFailure: true
  captureConsole: true
  captureNetworkFailures: true
  redact:
    - "(?i)authorization"
    - "(?i)cookie"
    - "(?i)token"
    - "(?i)password"
`;
}

export function runInit(
  projectRoot: string,
  options: { configFile?: string; force?: boolean; baseUrl?: string } = {},
): InitResult {
  const configFile = options.configFile ?? 'veripath.config.yml';
  const configPath = resolveSafePath(projectRoot, configFile);

  let createdConfig = false;
  if (!fs.existsSync(configPath) || options.force) {
    const projectName = detectProjectName(projectRoot);
    const yamlContent = buildStarterConfigYaml(projectName, options.baseUrl);
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, yamlContent, 'utf8');
    createdConfig = true;
  }

  const gitignorePath = resolveSafePath(projectRoot, '.gitignore');
  const requiredEntries = ['.veripath/', '*.storage-state.json'];
  let updatedGitignore = false;

  if (fs.existsSync(gitignorePath)) {
    const current = fs.readFileSync(gitignorePath, 'utf8');
    const missing = requiredEntries.filter((entry) => !current.includes(entry));
    if (missing.length > 0) {
      const prefix = current.endsWith('\n') ? '' : '\n';
      fs.appendFileSync(gitignorePath, `${prefix}\n# VeriPath\n${missing.join('\n')}\n`, 'utf8');
      updatedGitignore = true;
    }
  } else {
    fs.writeFileSync(gitignorePath, `# VeriPath\n${requiredEntries.join('\n')}\n`, 'utf8');
    updatedGitignore = true;
  }

  return {
    createdConfig,
    configPath,
    updatedGitignore,
  };
}
