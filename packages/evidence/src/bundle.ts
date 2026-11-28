import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  type ArtifactDigest,
  type RunManifest,
  resolveSafePath,
  sanitizeSlug,
  type VerificationReport,
} from '@veripath/core';

export interface LatestRunPointer {
  runId: string;
  updatedAt: string;
}

export interface BundleVerificationResult {
  valid: boolean;
  runId: string;
  checkedArtifacts: number;
  errors: string[];
}

export function createRunId(date = new Date()): string {
  const iso = date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${iso}-${suffix}`;
}

export function sha256File(filePath: string): { sha256: string; bytes: number } {
  const data = fs.readFileSync(filePath);
  const sha256 = crypto.createHash('sha256').update(data).digest('hex');
  return { sha256, bytes: data.byteLength };
}

export function ensureRunDirectories(
  outputDirectory: string,
  runId: string,
): { runDir: string; journeysDir: string } {
  const runDir = resolveSafePath(outputDirectory, sanitizeSlug(runId));
  const journeysDir = resolveSafePath(runDir, 'journeys');
  fs.mkdirSync(journeysDir, { recursive: true });
  return { runDir, journeysDir };
}

export function ensureJourneyDirectory(journeysDir: string, journeyId: string): string {
  const journeyDir = resolveSafePath(journeysDir, sanitizeSlug(journeyId));
  fs.mkdirSync(journeyDir, { recursive: true });
  return journeyDir;
}

export function writeJsonArtifact(rootDir: string, relativePath: string, data: unknown): string {
  const fullPath = resolveSafePath(rootDir, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return fullPath;
}

export function writeTextArtifact(rootDir: string, relativePath: string, content: string): string {
  const fullPath = resolveSafePath(rootDir, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
  return fullPath;
}

function collectFilesRecursively(
  baseDir: string,
  currentDir: string,
  excludeNames: Set<string>,
): string[] {
  const files: string[] = [];
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursively(baseDir, full, excludeNames));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      if (!excludeNames.has(rel)) {
        files.push(rel);
      }
    }
  }
  return files.sort();
}

export function buildManifestAndWrite(runDir: string, report: VerificationReport): RunManifest {
  const relativeFiles = collectFilesRecursively(runDir, runDir, new Set(['manifest.json']));
  const artifacts: ArtifactDigest[] = relativeFiles.map((rel) => {
    const full = resolveSafePath(runDir, rel);
    const { sha256, bytes } = sha256File(full);
    return { relativePath: rel, sha256, bytes };
  });

  const manifest: RunManifest = {
    schemaVersion: report.schemaVersion,
    veripathVersion: report.veripathVersion,
    runId: report.runId,
    startedAt: report.startedAt,
    endedAt: report.endedAt,
    targetOrigin: report.targetOrigin,
    configHash: report.configHash,
    git: report.git,
    browser: report.browser,
    overallStatus: report.overallStatus,
    redaction: report.redaction,
    artifacts,
  };

  writeJsonArtifact(runDir, 'manifest.json', manifest);
  return manifest;
}

export function writeLatestPointer(outputDirectory: string, runId: string): void {
  const pointer: LatestRunPointer = {
    runId,
    updatedAt: new Date().toISOString(),
  };
  writeJsonArtifact(outputDirectory, 'latest.json', pointer);
}

export function listRunIds(outputDirectory: string): string[] {
  if (!fs.existsSync(outputDirectory)) {
    return [];
  }
  const entries = fs.readdirSync(outputDirectory, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.isSymbolicLink())
    .map((e) => e.name)
    .filter((name) => fs.existsSync(path.join(outputDirectory, name, 'report.json')))
    .sort()
    .reverse();
}

export function resolveRunDirectory(
  outputDirectory: string,
  runSelector: 'latest' | 'previous' | string,
): { runId: string; runDir: string } | null {
  const runs = listRunIds(outputDirectory);

  if (runSelector === 'latest') {
    const pointerPath = resolveSafePath(outputDirectory, 'latest.json');
    if (fs.existsSync(pointerPath)) {
      try {
        const ptr = JSON.parse(fs.readFileSync(pointerPath, 'utf8')) as LatestRunPointer;
        if (ptr.runId) {
          const candidate = resolveSafePath(outputDirectory, sanitizeSlug(ptr.runId));
          if (fs.existsSync(path.join(candidate, 'report.json'))) {
            return { runId: ptr.runId, runDir: candidate };
          }
        }
      } catch {
        // Fallback to newest existing run directory if pointer is stale or missing
      }
    }
    const first = runs[0];
    if (!first) return null;
    return { runId: first, runDir: resolveSafePath(outputDirectory, first) };
  }

  if (runSelector === 'previous') {
    const latest = resolveRunDirectory(outputDirectory, 'latest');
    const previousId = latest ? runs.find((id) => id !== latest.runId) : runs[1];
    if (!previousId) return null;
    return { runId: previousId, runDir: resolveSafePath(outputDirectory, previousId) };
  }

  const safeDir = resolveSafePath(outputDirectory, sanitizeSlug(runSelector));
  if (!fs.existsSync(path.join(safeDir, 'report.json'))) {
    return null;
  }
  return { runId: runSelector, runDir: safeDir };
}

export function readReportFromRunDir(runDir: string): VerificationReport {
  const reportPath = resolveSafePath(runDir, 'report.json');
  return JSON.parse(fs.readFileSync(reportPath, 'utf8')) as VerificationReport;
}

export function verifyReportBundle(
  reportJsonPath: string,
  projectRoot: string,
): BundleVerificationResult {
  const errors: string[] = [];
  let safeReportPath: string;
  try {
    safeReportPath = resolveSafePath(projectRoot, reportJsonPath);
  } catch (err) {
    return {
      valid: false,
      runId: 'unknown',
      checkedArtifacts: 0,
      errors: [err instanceof Error ? err.message : String(err)],
    };
  }

  if (!fs.existsSync(safeReportPath)) {
    return {
      valid: false,
      runId: 'unknown',
      checkedArtifacts: 0,
      errors: [`Report file not found: ${safeReportPath}`],
    };
  }

  let report: VerificationReport;
  try {
    report = JSON.parse(fs.readFileSync(safeReportPath, 'utf8')) as VerificationReport;
  } catch (err) {
    return {
      valid: false,
      runId: 'unknown',
      checkedArtifacts: 0,
      errors: [`Invalid JSON in report.json: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  if (report.schemaVersion !== 1 || !report.runId || !Array.isArray(report.journeys)) {
    errors.push('Report schema validation failed (expected schemaVersion: 1, runId, and journeys)');
  }

  const runDir = path.dirname(safeReportPath);
  const manifestPath = path.join(runDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    errors.push('Missing manifest.json alongside report.json');
    return {
      valid: false,
      runId: report.runId ?? 'unknown',
      checkedArtifacts: 0,
      errors,
    };
  }

  let manifest: RunManifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as RunManifest;
  } catch (err) {
    errors.push(
      `Invalid JSON in manifest.json: ${err instanceof Error ? err.message : String(err)}`,
    );
    return {
      valid: false,
      runId: report.runId ?? 'unknown',
      checkedArtifacts: 0,
      errors,
    };
  }

  if (manifest.runId !== report.runId) {
    errors.push(
      `Run ID mismatch between report (${report.runId}) and manifest (${manifest.runId})`,
    );
  }

  let checkedArtifacts = 0;
  for (const artifact of manifest.artifacts) {
    checkedArtifacts += 1;
    let artifactFullPath: string;
    try {
      artifactFullPath = resolveSafePath(runDir, artifact.relativePath);
    } catch (err) {
      errors.push(
        `Unsafe artifact path "${artifact.relativePath}": ${err instanceof Error ? err.message : String(err)}`,
      );
      continue;
    }

    if (!fs.existsSync(artifactFullPath)) {
      errors.push(`Missing artifact: ${artifact.relativePath}`);
      continue;
    }

    const actual = sha256File(artifactFullPath);
    if (actual.sha256 !== artifact.sha256) {
      errors.push(
        `Hash mismatch for ${artifact.relativePath}: expected ${artifact.sha256}, got ${actual.sha256}`,
      );
    }
    if (actual.bytes !== artifact.bytes) {
      errors.push(
        `Byte size mismatch for ${artifact.relativePath}: expected ${artifact.bytes}, got ${actual.bytes}`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    runId: report.runId ?? 'unknown',
    checkedArtifacts,
    errors,
  };
}
