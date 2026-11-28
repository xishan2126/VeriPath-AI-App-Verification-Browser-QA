import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runInit } from './commands/init.js';
import { createCliProgram } from './program.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('veripath CLI', () => {
  it('registers all expected commands', () => {
    const program = createCliProgram();
    const names = program.commands.map((c) => c.name());
    expect(names).toEqual([
      'init',
      'doctor',
      'discover',
      'run',
      'report',
      'compare',
      'verify-report',
      'export',
      'mcp',
    ]);
  });

  it('init creates starter config without overwriting existing files unless --force', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'veripath-cli-'));
    tempDirs.push(dir);

    const first = runInit(dir);
    expect(first.createdConfig).toBe(true);
    expect(first.updatedGitignore).toBe(true);
    expect(fs.existsSync(path.join(dir, 'veripath.config.yml'))).toBe(true);
    expect(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8')).toContain('.veripath/');

    fs.appendFileSync(path.join(dir, 'veripath.config.yml'), '\n# user comment\n');
    const second = runInit(dir);
    expect(second.createdConfig).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'veripath.config.yml'), 'utf8')).toContain(
      '# user comment',
    );

    const forced = runInit(dir, { force: true });
    expect(forced.createdConfig).toBe(true);
    expect(fs.readFileSync(path.join(dir, 'veripath.config.yml'), 'utf8')).not.toContain(
      '# user comment',
    );
  });
});
