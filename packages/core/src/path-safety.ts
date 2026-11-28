import fs from 'node:fs';
import path from 'node:path';

export class PathSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathSafetyError';
  }
}

function isInsideRoot(rootResolved: string, candidate: string): boolean {
  const rel = path.relative(rootResolved, candidate);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function findNearestExistingAncestor(targetPath: string): string {
  let current = targetPath;
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return current;
}

/**
 * Resolves a candidate path under rootDir while rejecting traversal, external absolute paths,
 * null bytes, and symlink escapes outside rootDir.
 */
export function resolveSafePath(rootDir: string, candidatePath: string): string {
  if (!candidatePath || candidatePath.includes('\0')) {
    throw new PathSafetyError('Invalid path: empty or contains null byte');
  }

  const rootResolved = path.resolve(rootDir);
  const resolved = path.isAbsolute(candidatePath)
    ? path.resolve(candidatePath)
    : path.resolve(rootResolved, candidatePath);

  if (!isInsideRoot(rootResolved, resolved)) {
    throw new PathSafetyError(`Path escapes repository root: ${candidatePath}`);
  }

  // Symlink check: resolve realpath of rootDir (using nearest existing ancestor if rootDir doesn't exist yet)
  const rootExisting = findNearestExistingAncestor(rootResolved);
  const realRootExisting = fs.existsSync(rootExisting)
    ? fs.realpathSync(rootExisting)
    : rootExisting;
  const realRoot = path.resolve(realRootExisting, path.relative(rootExisting, rootResolved));

  // Only check symlink escape for existing ancestors inside rootResolved (or rootResolved itself)
  const existingAncestor = findNearestExistingAncestor(resolved);
  if (isInsideRoot(rootResolved, existingAncestor) && fs.existsSync(existingAncestor)) {
    const realAncestor = fs.realpathSync(existingAncestor);
    if (!isInsideRoot(realRoot, realAncestor)) {
      throw new PathSafetyError(`Symlink escapes repository root: ${candidatePath}`);
    }
  }

  // If the target itself exists and is a symlink, verify its resolved target too
  if (fs.existsSync(resolved)) {
    const realTarget = fs.realpathSync(resolved);
    if (!isInsideRoot(realRoot, realTarget)) {
      throw new PathSafetyError(`Target symlink escapes repository root: ${candidatePath}`);
    }
  }

  return resolved;
}

export function sanitizeSlug(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}
