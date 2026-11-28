import { execFileSync } from 'node:child_process';
import type { GitMetadata } from '@veripath/core';

function runGit(args: string[], cwd: string): string | null {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    }).trim();
  } catch {
    return null;
  }
}

export function collectGitMetadata(cwd: string): GitMetadata {
  const commit = runGit(['rev-parse', '--short=7', 'HEAD'], cwd);
  const branch = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
  const status = runGit(['status', '--porcelain'], cwd);

  return {
    commit: commit || null,
    branch: branch || null,
    dirty: status === null ? null : status.length > 0,
  };
}
