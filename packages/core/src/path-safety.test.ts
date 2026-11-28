import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PathSafetyError, resolveSafePath } from './path-safety.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('path-safety', () => {
  it('allows normal relative paths inside root', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veripath-path-'));
    tempDirs.push(root);
    const resolved = resolveSafePath(root, '.veripath/runs/latest');
    expect(resolved.startsWith(path.resolve(root))).toBe(true);
  });

  it('rejects path traversal and external absolute paths', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veripath-path-'));
    tempDirs.push(root);
    expect(() => resolveSafePath(root, '../../etc/passwd')).toThrow(PathSafetyError);
    expect(() => resolveSafePath(root, path.join(os.tmpdir(), 'outside'))).toThrow(PathSafetyError);
    expect(() => resolveSafePath(root, 'foo\0bar')).toThrow(PathSafetyError);
  });

  it('rejects symlink escapes pointing outside root when symlinks are supported', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veripath-root-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'veripath-outside-'));
    tempDirs.push(root, outside);

    const linkPath = path.join(root, 'escape-link');
    try {
      fs.symlinkSync(outside, linkPath, 'dir');
    } catch {
      // On Windows without Developer Mode/admin privileges, symlink creation may fail with EPERM.
      return;
    }

    expect(() => resolveSafePath(root, 'escape-link/secret.txt')).toThrow(PathSafetyError);
  });
});
