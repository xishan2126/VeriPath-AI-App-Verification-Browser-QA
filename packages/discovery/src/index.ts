import fs from 'node:fs';
import path from 'node:path';
import { resolveSafePath } from '@veripath/core';

export type PackageManagerHint = 'pnpm' | 'npm' | 'yarn' | 'bun' | 'unknown';
export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface RouteHint {
  path: string;
  sourceFile: string;
  confidence: ConfidenceLevel;
  reason: string;
}

export interface FormHint {
  sourceFile: string;
  action?: string;
  method?: string;
  hasPasswordField: boolean;
  hasEmailField: boolean;
  confidence: ConfidenceLevel;
  reason: string;
}

export interface DiscoveryResult {
  advisory: true;
  disclaimer: string;
  projectRoot: string;
  packageManager: PackageManagerHint;
  frameworks: Array<{ name: string; confidence: ConfidenceLevel; evidence: string }>;
  scripts: Record<string, string>;
  existingPlaywright: {
    configFiles: string[];
    testFiles: string[];
  };
  routes: RouteHint[];
  forms: FormHint[];
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'dist',
  'build',
  'coverage',
  '.veripath',
]);

const MAX_FILES_TO_SCAN = 1500;
const MAX_FILE_BYTES = 256 * 1024;

function walkFiles(rootDir: string, limit = MAX_FILES_TO_SCAN): string[] {
  const results: string[] = [];
  const queue: string[] = [rootDir];

  while (queue.length > 0 && results.length < limit) {
    const current = queue.shift();
    if (!current) break;

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (results.length >= limit) break;
      if (IGNORED_DIRS.has(entry.name)) continue;
      if (entry.isSymbolicLink()) continue;

      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        queue.push(full);
      } else if (entry.isFile()) {
        results.push(full);
      }
    }
  }
  return results;
}

function detectPackageManager(rootDir: string): PackageManagerHint {
  if (fs.existsSync(path.join(rootDir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(rootDir, 'package-lock.json'))) return 'npm';
  if (fs.existsSync(path.join(rootDir, 'yarn.lock'))) return 'yarn';
  if (
    fs.existsSync(path.join(rootDir, 'bun.lockb')) ||
    fs.existsSync(path.join(rootDir, 'bun.lock'))
  ) {
    return 'bun';
  }
  return 'unknown';
}

function normalizeRoutePath(raw: string): string {
  let clean = raw.replace(/\\/g, '/');
  if (!clean.startsWith('/')) clean = `/${clean}`;
  clean = clean.replace(/\/+/g, '/');
  return clean === '' ? '/' : clean;
}

function extractNextAppRoute(relPath: string): string | null {
  const normalized = relPath.replace(/\\/g, '/');
  const match = normalized.match(/(?:^|\/)(?:src\/)?app\/(.*\/)?page\.(?:tsx|ts|jsx|js)$/);
  if (!match) return null;
  const segments = (match[1] ?? '')
    .split('/')
    .filter(Boolean)
    .filter((s) => !(s.startsWith('(') && s.endsWith(')'))); // strip route groups
  return normalizeRoutePath(`/${segments.join('/')}`);
}

function extractNextPagesRoute(relPath: string): string | null {
  const normalized = relPath.replace(/\\/g, '/');
  const match = normalized.match(/(?:^|\/)(?:src\/)?pages\/(.*)\.(?:tsx|ts|jsx|js)$/);
  if (!match) return null;
  const sub = match[1] ?? '';
  if (sub.startsWith('api/') || sub === '_app' || sub === '_document' || sub === '_error') {
    return null;
  }
  const route = sub === 'index' ? '/' : `/${sub.replace(/\/index$/, '')}`;
  return normalizeRoutePath(route);
}

function extractSvelteKitRoute(relPath: string): string | null {
  const normalized = relPath.replace(/\\/g, '/');
  const match = normalized.match(/(?:^|\/)src\/routes\/(.*\/)?\+page\.(?:svelte|ts|js)$/);
  if (!match) return null;
  const sub = (match[1] ?? '').replace(/\/$/, '');
  return normalizeRoutePath(`/${sub}`);
}

export function discoverProject(projectRoot: string): DiscoveryResult {
  const safeRoot = resolveSafePath(projectRoot, '.');
  const packageManager = detectPackageManager(safeRoot);
  const frameworks: DiscoveryResult['frameworks'] = [];
  let scripts: Record<string, string> = {};

  const pkgPath = path.join(safeRoot, 'package.json');
  const allDeps = new Set<string>();
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      if (pkg.scripts && typeof pkg.scripts === 'object') {
        scripts = pkg.scripts;
      }
      for (const dep of Object.keys(pkg.dependencies ?? {})) allDeps.add(dep);
      for (const dep of Object.keys(pkg.devDependencies ?? {})) allDeps.add(dep);
    } catch {
      // Ignore malformed package.json in read-only discovery
    }
  }

  if (allDeps.has('next')) {
    frameworks.push({
      name: 'Next.js',
      confidence: 'high',
      evidence: 'package.json dependency "next"',
    });
  }
  if (allDeps.has('vite')) {
    frameworks.push({
      name: 'Vite',
      confidence: 'high',
      evidence: 'package.json dependency "vite"',
    });
  }
  if (allDeps.has('react-router') || allDeps.has('react-router-dom')) {
    frameworks.push({
      name: 'React Router',
      confidence: 'high',
      evidence: 'package.json dependency "react-router"',
    });
  }
  if (allDeps.has('nuxt')) {
    frameworks.push({
      name: 'Nuxt',
      confidence: 'high',
      evidence: 'package.json dependency "nuxt"',
    });
  } else if (allDeps.has('vue')) {
    frameworks.push({ name: 'Vue', confidence: 'high', evidence: 'package.json dependency "vue"' });
  }
  if (allDeps.has('@sveltejs/kit')) {
    frameworks.push({
      name: 'SvelteKit',
      confidence: 'high',
      evidence: 'package.json dependency "@sveltejs/kit"',
    });
  }
  if (allDeps.has('@angular/core')) {
    frameworks.push({
      name: 'Angular',
      confidence: 'high',
      evidence: 'package.json dependency "@angular/core"',
    });
  }

  const files = walkFiles(safeRoot);
  const playwrightConfigFiles: string[] = [];
  const playwrightTestFiles: string[] = [];
  const routes: RouteHint[] = [];
  const forms: FormHint[] = [];
  const seenRoutes = new Set<string>();

  const addRoute = (hint: RouteHint) => {
    const key = `${hint.path}::${hint.sourceFile}`;
    if (!seenRoutes.has(key)) {
      seenRoutes.add(key);
      routes.push(hint);
    }
  };

  for (const fullFile of files) {
    const rel = path.relative(safeRoot, fullFile).replace(/\\/g, '/');
    const base = path.basename(fullFile);

    if (/^playwright\.config\.(?:ts|js|mjs|cjs)$/.test(base)) {
      playwrightConfigFiles.push(rel);
      continue;
    }
    if (/\.(?:spec|test)\.(?:ts|js|tsx|jsx)$/.test(base) && rel.includes('playwright')) {
      playwrightTestFiles.push(rel);
    }

    const nextApp = extractNextAppRoute(rel);
    if (nextApp) {
      addRoute({
        path: nextApp,
        sourceFile: rel,
        confidence: 'high',
        reason: 'Next.js App Router page file',
      });
    }

    const nextPages = extractNextPagesRoute(rel);
    if (nextPages) {
      addRoute({
        path: nextPages,
        sourceFile: rel,
        confidence: 'high',
        reason: 'Next.js Pages Router file',
      });
    }

    const svelteRoute = extractSvelteKitRoute(rel);
    if (svelteRoute) {
      addRoute({
        path: svelteRoute,
        sourceFile: rel,
        confidence: 'high',
        reason: 'SvelteKit +page route file',
      });
    }

    if (base.endsWith('.html') && !rel.startsWith('dist/')) {
      const htmlRoute = base === 'index.html' ? '/' : `/${base}`;
      addRoute({
        path: htmlRoute,
        sourceFile: rel,
        confidence: 'medium',
        reason: 'Static HTML file',
      });
    }

    if (!/\.(?:tsx|ts|jsx|js|vue|svelte|html)$/.test(base)) {
      continue;
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(fullFile);
    } catch {
      continue;
    }
    if (stat.size > MAX_FILE_BYTES) continue;

    let content: string;
    try {
      content = fs.readFileSync(fullFile, 'utf8');
    } catch {
      continue;
    }

    // React Router <Route path="/..." />
    for (const match of content.matchAll(/<Route[^>]*\bpath\s*=\s*["']([^"']+)["']/g)) {
      const routePath = match[1];
      if (routePath) {
        addRoute({
          path: normalizeRoutePath(routePath),
          sourceFile: rel,
          confidence: 'medium',
          reason: 'React Router <Route path=...> declaration',
        });
      }
    }

    // Express / Node HTTP simple route hints
    for (const match of content.matchAll(/(?:app|router)\.(?:get|post)\(\s*["'](\/[^"']*)["']/g)) {
      const routePath = match[1];
      if (routePath && !routePath.startsWith('/api')) {
        addRoute({
          path: normalizeRoutePath(routePath),
          sourceFile: rel,
          confidence: 'low',
          reason: 'Server route handler pattern',
        });
      }
    }

    // Form hints
    if (/<form\b/i.test(content)) {
      const actionMatch = content.match(/<form[^>]*\baction\s*=\s*["']([^"']+)["']/i);
      const methodMatch = content.match(/<form[^>]*\bmethod\s*=\s*["']([^"']+)["']/i);
      forms.push({
        sourceFile: rel,
        action: actionMatch?.[1],
        method: methodMatch?.[1]?.toUpperCase(),
        hasPasswordField: /type\s*=\s*["']password["']/i.test(content),
        hasEmailField: /type\s*=\s*["']email["']/i.test(content),
        confidence: 'medium',
        reason: 'HTML/JSX <form> element detected in source',
      });
    }
  }

  return {
    advisory: true,
    disclaimer:
      'Discovery results are read-only static hints and may miss dynamic, runtime-generated, or authenticated routes.',
    projectRoot: safeRoot,
    packageManager,
    frameworks,
    scripts,
    existingPlaywright: {
      configFiles: playwrightConfigFiles,
      testFiles: playwrightTestFiles,
    },
    routes: routes.slice(0, 200),
    forms: forms.slice(0, 100),
  };
}
