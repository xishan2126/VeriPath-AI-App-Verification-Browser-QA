# Architecture

VeriPath is organized as a strict TypeScript pnpm monorepo:

- `packages/core`: Zod v4 config schemas (`version: 1`), journey DSL, safe regex validator, URL origin allowlist, path/symlink safety, redaction engine, result aggregation, and run comparison.
- `packages/discovery`: Read-only static framework/route/form detector.
- `packages/evidence`: Run directory management, SHA-256 artifact digests (`manifest.json`), `latest.json` pointer, git metadata collector, and `verifyReportBundle`.
- `packages/reporter`: Terminal, Markdown, JSON, and strictly-escaped self-contained HTML renderers built from the unified `VerificationReport` schema.
- `packages/runner`: Playwright Chromium execution engine with isolated `BrowserContext` per journey, navigation interception, console/network capture, `@axe-core/playwright` baseline checks, and `.spec.ts` export.
- `packages/mcp`: Official `@modelcontextprotocol/sdk` stdio server wrapping the exact same core/runner/evidence APIs.
- `apps/cli`: Commander CLI (`veripath`).
- `examples/demo-app`: Disposable local HTTP fixture with passing and intentional failing/blocked routes.
