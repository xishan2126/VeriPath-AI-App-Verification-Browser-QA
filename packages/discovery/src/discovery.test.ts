import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { discoverProject } from './index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('discoverProject', () => {
  it('detects package manager, Next.js routes, and forms read-only', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veripath-disc-'));
    tempDirs.push(root);

    fs.writeFileSync(path.join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n');
    fs.writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({
        name: 'sample-next',
        scripts: { dev: 'next dev' },
        dependencies: { next: '15.0.0', react: '19.0.0' },
      }),
    );
    fs.mkdirSync(path.join(root, 'src/app/login'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'src/app/page.tsx'),
      'export default function Home() { return <main>Home</main>; }',
    );
    fs.writeFileSync(
      path.join(root, 'src/app/login/page.tsx'),
      'export default function Login() { return <form><input type="email" /><input type="password" /></form>; }',
    );

    const result = discoverProject(root);
    expect(result.advisory).toBe(true);
    expect(result.packageManager).toBe('pnpm');
    expect(result.frameworks.some((f) => f.name === 'Next.js')).toBe(true);
    expect(result.routes.map((r) => r.path)).toContain('/');
    expect(result.routes.map((r) => r.path)).toContain('/login');
    expect(result.forms).toHaveLength(1);
    expect(result.forms[0]?.hasEmailField).toBe(true);
    expect(result.forms[0]?.hasPasswordField).toBe(true);
  });
});
