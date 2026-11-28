import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface DemoAppInstance {
  server: http.Server;
  url: string;
  port: number;
  projects: Array<{ id: number; name: string }>;
  close: () => Promise<void>;
}

function htmlPage(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; max-width: 780px; }
    nav { display: flex; gap: 16px; margin-bottom: 24px; flex-wrap: wrap; }
    input, button { padding: 8px 12px; font-size: 1rem; }
    .error { color: #b91c1c; margin-top: 8px; }
  </style>
</head>
<body>
  <nav>
    <a href="/">Home</a>
    <a href="/login">Sign in</a>
    <a href="/dashboard">Dashboard</a>
    <a href="/projects/new">New project</a>
  </nav>
  <main>
    ${body}
  </main>
</body>
</html>`;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k) out[k] = v.join('=');
  }
  return out;
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export async function startDemoAppServer(
  options: { host?: string; port?: number; slowDelayMs?: number } = {},
): Promise<DemoAppInstance> {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 0;
  const slowDelayMs = options.slowDelayMs ?? 12000;
  const projects: Array<{ id: number; name: string }> = [];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${host}`);
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        htmlPage(
          'VeriPath Demo App',
          `<h1>VeriPath Demo App</h1>
          <p>Local test fixture for deterministic browser verification.</p>
          <a href="/projects/new">Create a project</a>`,
        ),
      );
      return;
    }

    if (req.method === 'GET' && pathname === '/login') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        htmlPage(
          'Sign in — VeriPath Demo',
          `<h1>Sign in</h1>
          <form id="login-form" novalidate>
            <label for="email">Email</label>
            <input id="email" name="email" type="email" placeholder="you@example.com" />
            <label for="password">Password</label>
            <input id="password" name="password" type="password" />
            <button type="submit">Sign in</button>
            <p id="login-error" class="error" role="alert"></p>
          </form>
          <script>
            document.getElementById('login-form').addEventListener('submit', async (e) => {
              e.preventDefault();
              const email = document.getElementById('email').value.trim();
              const password = document.getElementById('password').value;
              const errEl = document.getElementById('login-error');
              if (!email) {
                errEl.textContent = 'Email is required';
                return;
              }
              const resp = await fetch('/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
              });
              if (resp.ok) {
                window.location.href = '/dashboard';
              } else {
                const data = await resp.json();
                errEl.textContent = data.error || 'Sign in failed';
              }
            });
          </script>`,
        ),
      );
      return;
    }

    if (req.method === 'POST' && pathname === '/login') {
      const body = await readBody(req);
      let email = '';
      try {
        const parsed = JSON.parse(body) as { email?: string };
        email = (parsed.email ?? '').trim();
      } catch {
        // ignore
      }
      if (!email) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Email is required' }));
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': 'veripath_session=demo-session-token-12345; HttpOnly; Path=/',
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === 'GET' && pathname === '/dashboard') {
      const cookies = parseCookies(req.headers.cookie);
      const authed = cookies.veripath_session === 'demo-session-token-12345';
      res.writeHead(authed ? 200 : 401, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        htmlPage(
          'Dashboard — VeriPath Demo',
          authed
            ? `<h1>Dashboard</h1><p>Signed in session active.</p>`
            : `<h1>Unauthorized</h1><p>Please sign in first.</p>`,
        ),
      );
      return;
    }

    if (req.method === 'GET' && pathname === '/projects/new') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        htmlPage(
          'New Project — VeriPath Demo',
          `<h1>New Project</h1>
          <form id="project-form">
            <label for="project-name">Project name</label>
            <input id="project-name" name="name" type="text" placeholder="Alpha Launch" />
            <button type="submit">Create project</button>
          </form>
          <div id="project-result"></div>
          <script>
            document.getElementById('project-form').addEventListener('submit', async (e) => {
              e.preventDefault();
              const name = document.getElementById('project-name').value;
              const resp = await fetch('/api/projects', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name })
              });
              const data = await resp.json();
              const out = document.getElementById('project-result');
              if (resp.ok) {
                const h = document.createElement('h2');
                h.textContent = 'Project created: ' + data.name;
                out.replaceChildren(h);
              } else {
                out.textContent = data.error || 'Error creating project';
              }
            });
          </script>`,
        ),
      );
      return;
    }

    if (req.method === 'POST' && pathname === '/api/projects') {
      const body = await readBody(req);
      try {
        const parsed = JSON.parse(body) as { name?: string };
        const name = (parsed.name ?? '').trim();
        if (!name) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Project name is required' }));
          return;
        }
        const created = { id: projects.length + 1, name };
        projects.push(created);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(created));
        return;
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
        return;
      }
    }

    if (req.method === 'GET' && pathname === '/broken') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        htmlPage(
          'Broken Route — VeriPath Demo',
          `<h1>Broken Route</h1>
          <p id="hostile-text">&lt;script&gt;window.__xss=1&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;</p>
          <script>
            console.error('Demo console error: <script>window.__xss=1</script>');
          </script>
          <script>
            throw new Error('Intentional uncaught demo error');
          </script>`,
        ),
      );
      return;
    }

    if (req.method === 'GET' && pathname === '/fail-page') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        htmlPage(
          'API Fail Page — VeriPath Demo',
          `<h1>API Fail Fixture</h1>
          <p id="status">Loading...</p>
          <script>
            fetch('/api/fail').then(r => {
              document.getElementById('status').textContent = 'API returned ' + r.status;
            });
          </script>`,
        ),
      );
      return;
    }

    if (pathname === '/api/fail') {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Intentional server error' }));
      return;
    }

    if (req.method === 'GET' && pathname === '/slow') {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(htmlPage('Slow Route', '<h1>Finally loaded</h1>'));
        }
      }, slowDelayMs);
      return;
    }

    if (req.method === 'GET' && pathname === '/redirect-off-origin') {
      res.writeHead(302, { Location: 'https://example.com/' });
      res.end();
      return;
    }

    if (req.method === 'GET' && pathname === '/secret-leak-test') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        htmlPage(
          'Redaction Test Route',
          `<h1>Redaction Test</h1>
          <script>
            console.error('Authorization: Bearer sk_test_51MockSecretToken123456 password=SyntheticDemoPassword99');
          </script>`,
        ),
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(htmlPage('Not Found', '<h1>404 Not Found</h1>'));
  });

  await new Promise<void>((resolve) => {
    server.listen(port, host, () => resolve());
  });

  const addr = server.address() as AddressInfo;
  const actualPort = addr.port;
  const url = `http://${host}:${actualPort}`;

  return {
    server,
    url,
    port: actualPort,
    projects,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
