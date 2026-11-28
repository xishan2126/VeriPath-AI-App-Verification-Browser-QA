import fs from 'node:fs';
import { loadConfigFile, VERIPATH_VERSION } from '@veripath/core';
import { chromium } from 'playwright';

export interface DoctorCheckResult {
  ok: boolean;
  veripathVersion: string;
  nodeVersion: string;
  nodeSupported: boolean;
  browser: {
    name: 'chromium';
    executablePath: string;
    installed: boolean;
  };
  config: {
    found: boolean;
    valid: boolean;
    error?: string;
    projectName?: string;
    journeyCount?: number;
  };
}

export async function runDoctor(
  projectRoot: string,
  configFile = 'veripath.config.yml',
): Promise<DoctorCheckResult> {
  const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] ?? '0', 10);
  const nodeSupported = nodeMajor >= 20;

  let executablePath = '';
  let browserInstalled = false;
  try {
    executablePath = chromium.executablePath();
    browserInstalled = Boolean(executablePath && fs.existsSync(executablePath));
  } catch {
    browserInstalled = false;
  }

  let configFound = false;
  let configValid = false;
  let configError: string | undefined;
  let projectName: string | undefined;
  let journeyCount: number | undefined;

  try {
    const config = loadConfigFile(projectRoot, configFile);
    configFound = true;
    configValid = true;
    projectName = config.project.name;
    journeyCount = config.journeys.length;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    configFound = !msg.includes('Config file not found');
    configValid = false;
    configError = msg;
  }

  return {
    ok: nodeSupported && browserInstalled && (!configFound || configValid),
    veripathVersion: VERIPATH_VERSION,
    nodeVersion: process.version,
    nodeSupported,
    browser: {
      name: 'chromium',
      executablePath,
      installed: browserInstalled,
    },
    config: {
      found: configFound,
      valid: configValid,
      error: configError,
      projectName,
      journeyCount,
    },
  };
}
