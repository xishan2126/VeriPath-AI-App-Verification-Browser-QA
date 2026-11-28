# VeriPath — Implementation Plan & Dependency Notes

**Status:** MVP Complete (v0.1.0)
**Target:** Local-first user-journey verification workbench (CLI + Playwright Runner + Evidence Bundle + Reporter + MCP Server + Demo Fixture)

## Selected Package Versions (Verified 2026-11-28)

- Node.js: `>=20.0.0` (verified locally on `v24.16.0`)
- Package manager: `pnpm@11.5.1`
- `playwright`: `1.65.1` (Chromium engine)
- `@axe-core/playwright`: `4.14.1`
- `@modelcontextprotocol/sdk`: `1.32.2`
- `zod`: `4.6.7`
- `yaml`: `2.9.1`
- `commander`: `15.1.0`
- `vitest`: `5.1.2`
- `@biomejs/biome`: `2.6.9`

## Frozen MVP Scope

1. `@veripath/core`: Strict Zod config schema (`version: 1`), journey DSL (`open`, `click`, `fill`, `select`, `check`, `uncheck`, `press`, `waitFor`, `expect`), safe regex validator, URL/origin allowlist & target authorization enforcement, path traversal & symlink escape prevention, secret/PII redaction, result aggregation (`PASS | FAIL | SKIPPED | BLOCKED | NOT_CONFIGURED`), run comparison.
2. `@veripath/discovery`: Read-only static framework/route/form detector (Next.js, Vite, React Router, Vue/Nuxt, SvelteKit, Angular, Express, static HTML) with confidence levels and source attribution.
3. `@veripath/evidence`: SHA-256 artifact manifests, run bundle management, `latest` pointer, git metadata capture, report verification (`verify-report`).
4. `@veripath/runner`: Playwright Chromium isolated per-journey execution, origin-lock navigation interception, page/console/network error capture (no request/response bodies by default), failure screenshots & `trace.zip`, responsive viewport smoke checks, `@axe-core/playwright` baseline checks, Playwright `.spec.ts` export.
5. `@veripath/reporter`: Unified JSON, Markdown, self-contained HTML (strictly escaped, zero external runtime assets), and terminal text output.
6. `@veripath/mcp`: Official MCP SDK stdio server wrapping core functions (`veripath_doctor`, `veripath_discover`, `veripath_list_journeys`, `veripath_run_journey`, `veripath_run_smoke`, `veripath_get_run`, `veripath_get_failure`, `veripath_compare_runs`, `veripath_export_playwright`), bounded output, zero shell execution.
7. `veripath` (`apps/cli`): `init`, `doctor`, `discover`, `run`, `report`, `compare`, `verify-report`, `export`, `mcp`.
8. `examples/demo-app`: Local HTTP fixture with passing, failing, 500 API, console error, XSS text, slow timeout, and off-origin redirect routes.
