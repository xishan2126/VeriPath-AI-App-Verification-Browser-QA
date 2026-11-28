import { type ChildProcess, execFileSync, spawn } from 'node:child_process';

export interface StartedServer {
  stop: () => Promise<void>;
}

async function waitForServerReady(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(url, { method: 'GET' });
      if (resp.status < 500) {
        return;
      }
    } catch {
      // keep polling until deadline
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Local server did not become ready at ${url} within ${timeoutMs}ms`);
}

function killProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (!pid) return;

  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        timeout: 3000,
      });
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore if already exited
      }
    }
  } else {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore if already exited
      }
    }
  }
  child.stdout?.destroy();
  child.stderr?.destroy();
  child.unref();
}

export async function startReviewedLocalServer(options: {
  command: string;
  url: string;
  cwd: string;
  timeoutMs: number;
}): Promise<StartedServer> {
  const child: ChildProcess = spawn(options.command, {
    cwd: options.cwd,
    shell: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'ignore', 'ignore'],
  });

  let exited = false;
  let exitCode: number | null = null;
  child.on('exit', (code) => {
    exited = true;
    exitCode = code;
  });

  try {
    const deadline = Date.now() + options.timeoutMs;
    while (Date.now() < deadline) {
      if (exited) {
        throw new Error(`Local server command exited early with code ${exitCode ?? 'unknown'}`);
      }
      try {
        await waitForServerReady(options.url, Math.min(1000, deadline - Date.now()));
        break;
      } catch {
        if (Date.now() >= deadline) {
          throw new Error(
            `Local server did not respond at ${options.url} within ${options.timeoutMs}ms`,
          );
        }
      }
    }
  } catch (err) {
    killProcessTree(child);
    throw err;
  }

  return {
    stop: async () => {
      if (!exited) {
        killProcessTree(child);
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => resolve(), 1500);
          child.once('exit', () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
    },
  };
}
