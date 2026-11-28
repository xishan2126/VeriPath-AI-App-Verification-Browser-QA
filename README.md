# VeriPath

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20.0.0-339933?logo=node.js)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue?logo=typescript)](https://www.typescriptlang.org/)

> *Turn "the AI says it works" into reproducible evidence that your app's real user journeys actually work.*

**VeriPath** is a free, open-source, local-first browser testing and QA tool for web apps built by humans, AI coding agents, or both.

## What Does It Do? (In Plain English)

When you build a web app with AI (or quickly ship changes), a green build or a pretty homepage doesn't prove that **sign-up, forms, API calls, or navigation actually work**.

VeriPath lets you:
1. **Write short, readable checklists ("journeys") in YAML** — e.g., *"open `/login`, click Sign in, expect `Email is required`"*.
2. **Replay them in a real Chromium browser** via Playwright — no AI API key, cloud account, or paid dashboard required.
3. **Get proof when things pass—and full evidence when they fail** — screenshots, Playwright traces, console errors, and HTTP 4xx/5xx failures, with passwords/tokens automatically redacted.
4. **Let your AI coding agent run the same checks safely via MCP** — so your agent can verify its own code edits instead of guessing.

```text
  Your App (localhost) ──▶ VeriPath Runner (Chromium) ──▶ Evidence Bundle (.veripath/runs/)
                                 ▲                            ├── index.html (visual report)
                                 │                            ├── report.md / report.json
                           YAML Journeys                      ├── screenshot.png & trace.zip
                           + AI Agent (MCP)                   └── manifest.json (SHA-256 hashes)
```

---

## Why VeriPath?

AI coding assistants can make a page look finished quickly without proving that forms persist, sessions survive, APIs succeed, or navigation links work. VeriPath bridges that gap with five core principles:

1. **Journey-first, not prompt-first:** Journeys are versioned YAML steps replayed deterministically without requiring an LLM API key.
2. **Evidence is first-class:** Failures capture URL, step timeline, screenshot, Playwright `trace.zip`, console/page errors, failed network requests, and reproduction steps.
3. **Change-aware:** Compare runs (`veripath compare`) to spot regressions or fixes after code edits.
4. **Agent-accessible via MCP:** Coding agents can inspect journeys, run checks, and read redacted failure evidence without arbitrary shell access.
5. **Local-first and portable:** No account, hosted SaaS, or telemetry. Export verified journeys directly to standard Playwright `.spec.ts` files.

---

## Quick Start

### Prerequisites

- Node.js `>=22.13.0` (required by `pnpm@11.5.1`; compiled CLI targets Node.js `>=20.0.0`)
- `pnpm` (`11.x`)

### Build from source & run against the built-in demo fixture

```bash
pnpm install
pnpm --filter @veripath/runner exec playwright install chromium
pnpm build
```

Run the bundled demo fixture (configured with both passing and intentional failure routes so you can see evidence capture in action):

```bash
node apps/cli/dist/bin.js doctor --config examples/sample-journeys/demo.veripath.config.yml
node apps/cli/dist/bin.js run --config examples/sample-journeys/demo.veripath.config.yml --profile passing --allow-server-command
```

Or initialize VeriPath in your own project:

```bash
npx veripath init
npx veripath doctor
npx veripath discover
npx veripath run --url http://127.0.0.1:3000
npx veripath report --latest
```

---

## Example Journey Configuration (`veripath.config.yml`)

```yaml
version: 1
project:
  name: sample-app
  baseUrl: http://127.0.0.1:3000
  allowedOrigins:
    - http://127.0.0.1:3000

browser:
  engines: [chromium]
  defaultTimeoutMs: 8000
  actionTimeoutMs: 5000
  viewports:
    desktop: { width: 1440, height: 900 }
    mobile: { width: 390, height: 844 }

profiles:
  quick:
    journeys: [home-renders, sign-in-validation]

journeys:
  - id: home-renders
    title: Home page renders
    tags: [smoke, public]
    steps:
      - open: /
      - expect:
          url: "/"
      - expect:
          visible: main

  - id: sign-in-validation
    title: Empty sign-in form shows validation
    tags: [smoke, auth]
    steps:
      - open: /login
      - click:
          role: button
          name: "Sign in"
      - expect:
          visible: "Email is required"
```

---

## Example Demo Terminal Output

```text
VeriPath — Verification Report
Target: http://127.0.0.1:3456
...
Journeys: 4 total | 4 passed | 0 failed | 0 blocked | 0 skipped | 0 not configured
Browser: chromium
Overall: PASS
```

When a demo failure route runs (for example, `api-500-capture` in `examples/demo-app`), VeriPath marks the status `FAIL` (or `BLOCKED` for cross-origin redirects), records the failing step, captures `screenshot.png`, `trace.zip`, `console.json`, and `network.json`, and writes a SHA-256 verified `manifest.json` alongside `report.json`, `report.md`, and a self-contained `index.html`.

VeriPath reports five explicit statuses: `PASS`, `FAIL`, `SKIPPED`, `BLOCKED`, and `NOT_CONFIGURED`. Skipped or unconfigured checks are never counted as `PASS`.

---

## CLI Commands

| Command | Purpose |
|---|---|
| `veripath init` | Create starter `veripath.config.yml` and update `.gitignore` |
| `veripath doctor` | Check Node.js runtime, config validity, and Chromium binary |
| `veripath discover` | Read-only static scan for frameworks, route files, and forms |
| `veripath run` | Execute journeys and save evidence under `.veripath/runs/<run-id>/` |
| `veripath report` | Render stored run in `text`, `json`, `markdown`, or `html` |
| `veripath compare` | Compare two runs and report regressions/fixes |
| `veripath verify-report <path>` | Verify `report.json` schema and SHA-256 digests in `manifest.json` |
| `veripath export --format playwright` | Export journeys to standalone `.spec.ts` files |
| `veripath mcp` | Start the stdio MCP server |

---

## MCP Integration

Start the stdio MCP server from your workspace:

```bash
node apps/cli/dist/bin.js mcp
```

Exposed tools:

- `veripath_doctor` (read-only)
- `veripath_discover` (read-only)
- `veripath_list_journeys` (read-only)
- `veripath_run_journey` (origin-allowlist enforced)
- `veripath_run_smoke` (named config profile only)
- `veripath_get_run` (read-only)
- `veripath_get_failure` (redacted, paginated evidence)
- `veripath_compare_runs` (read-only)
- `veripath_export_playwright` (requires `confirmWrite: true` and safe relative path)

See [docs/mcp.md](docs/mcp.md) for details and client setup notes.

---

## Supported Stack & Known Limitations

- **Node.js:** 22, 24 tested in CI with `pnpm@11.5.1` (verified locally on Node v24.16.0; compiled CLI targets Node `>=20.0.0`)
- **Browser engine (v0.1):** Chromium via Playwright `1.65.1` (Firefox and WebKit are deferred)
- **Accessibility:** Optional `expect.a11y` baseline via `@axe-core/playwright` (automated checks cannot prove full WCAG conformance)
- **Assurance scope:** A `PASS` result confirms only that configured journeys succeeded against the target environment; it does not certify that an application is bug-free, secure, or production-safe.

See [docs/known-limitations.md](docs/known-limitations.md) and [docs/privacy.md](docs/privacy.md) for full details.

---

## Documentation

- [Getting Started](docs/getting-started.md)
- [Journey DSL Reference](docs/journeys.md)
- [MCP Server Guide](docs/mcp.md)
- [CI & GitHub Actions](docs/ci.md)
- [Privacy & Security Controls](docs/privacy.md)
- [Architecture](docs/architecture.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Known Limitations](docs/known-limitations.md)

## Repository Layout (At a Glance)

| Folder | What's Inside |
|---|---|
| `apps/cli` | `veripath` CLI commands (`init`, `doctor`, `discover`, `run`, `report`, `compare`, `verify-report`, `export`, `mcp`) |
| `packages/core` | YAML config schema (`version: 1`), URL allowlists, redaction, path safety, run comparison |
| `packages/runner` | Playwright Chromium runner, redirect blocking, trace/screenshot capture, `.spec.ts` export |
| `packages/evidence` | SHA-256 `manifest.json` digests, bundle storage, git metadata, integrity verification |
| `packages/reporter` | Self-contained HTML, Markdown, JSON, and terminal report renderers |
| `packages/discovery` | Read-only static framework, route, and form detector |
| `packages/mcp` | Stdio MCP server for AI coding agents (9 bounded tools, no shell execution) |
| `examples/demo-app` | Local demo web app with passing, HTTP 500, timeout, XSS, and off-origin redirect fixtures |
| `templates/` | Starter `veripath.config.yml` templates for React/Vite, Next.js, and static HTML |
| `integrations/github-action` | Composite GitHub Action for running VeriPath in CI |

## Contributing & License

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [LICENSE](LICENSE) (MIT).
