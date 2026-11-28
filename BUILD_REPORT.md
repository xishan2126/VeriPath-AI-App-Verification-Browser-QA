# VeriPath — Build & Verification Report

**Build Date:** 2026-11-28
**Runtime Tested:** Node.js `v24.16.0`, `pnpm 11.5.1`, Windows (`win32`)
**Playwright Browser:** Chromium `159.0.8154.6` (`playwright@1.65.1`)

---

## 1. Exact Commands & Observed Verification Results

| Check | Command | Observed Result |
|---|---|---|
| Workspace build | `pnpm build` | Exit code `0` across all 8 TypeScript workspace packages |
| Strict typecheck | `pnpm typecheck` | Exit code `0` (`tsc -p tsconfig.json --noEmit` across all 8 packages) |
| Lint & formatting | `pnpm lint` | Exit code `0` (`biome check .` checked 65 files, 0 errors, 0 warnings) |
| Unit & integration tests | `pnpm test` | Exit code `0`: **12 test files passed, 31 tests passed** (30 unit tests across `core`, `discovery`, `evidence`, `reporter`, `mcp`, `cli` + 1 full Chromium integration suite against `examples/demo-app`) |
| CLI passing profile | `node apps/cli/dist/bin.js run --config examples/sample-journeys/demo.veripath.config.yml --profile passing --allow-server-command` | Exit code `0`: `4 total | 4 passed | 0 failed | 0 blocked | 0 skipped | 0 not configured` |
| CLI mixed failure/blocked profile | `node apps/cli/dist/bin.js run --config examples/sample-journeys/demo.veripath.config.yml --profile all-demo --allow-server-command` | Exit code `1`: `7 total | 4 passed | 2 failed | 1 blocked`; saved screenshots, `trace.zip`, `console.json`, `network.json`, `index.html`, `report.md`, `report.json`, `manifest.json` |
| Run comparison | `node apps/cli/dist/bin.js compare --config examples/sample-journeys/demo.veripath.config.yml --latest --previous` | Exit code `0`: `Regressions: 0 | Fixes: 0 | Unchanged: 4 | Added: 3 | Removed: 0` |
| Bundle integrity check | `node apps/cli/dist/bin.js verify-report .veripath/runs/20261128T090622Z-43da/report.json` | Exit code `0`: `VERIFIED run 20261128T090622Z-43da (30 artifact(s) matched SHA-256 manifest)` |
| MCP stdio handshake | `node apps/cli/dist/bin.js mcp` (`initialize` + `tools/list`) | Exit code `0`: returned protocol `2024-11-05` and all 9 Zod-validated tools |
| Package dry run | `pnpm --filter veripath pack --dry-run` | Exit code `0`: `veripath-0.1.0.tgz` contains `dist/**`, `LICENSE`, `package.json` |
| Clean temp dir init & doctor | `node ".../apps/cli/dist/bin.js" init` + `doctor` in fresh temp dir | Exit code `0`: created `veripath.config.yml`, updated `.gitignore`, Chromium & config `OK` |

---

## 2. Implemented MVP Features

- **Core (`packages/core`):**
  - Strict Zod v4 configuration schema (`version: 1`) rejecting unknown top-level keys, duplicate journey IDs, invalid step shapes, and profiles referencing missing journeys/viewports.
  - Safe regex validator rejecting nested quantifiers, backreferences, lookbehinds, and oversized patterns, while supporting `(?i)` prefixes.
  - Origin allowlist & remote target authorization (`allowRemoteTarget` + `authorizedTargetAcknowledgement` required for non-local origins; dangerous protocols blocked).
  - Path traversal & symlink escape prevention (`resolveSafePath` using `fs.realpathSync`).
  - Redaction of bearer/basic tokens, JWTs, API keys, passwords, sensitive headers, query tokens, and runtime `${ENV_VAR}` secrets.
  - Explicit five-state status model (`PASS`, `FAIL`, `SKIPPED`, `BLOCKED`, `NOT_CONFIGURED`) where skipped/unconfigured/blocked checks never count as `PASS`.
  - Deterministic run comparison (`compareRuns`) flagging origin/config mismatches.
- **Discovery (`packages/discovery`):** Read-only static detection of package manager, scripts, frameworks (`Next.js`, `Vite`, `React Router`, `Vue`, `Nuxt`, `SvelteKit`, `Angular`), route hints, HTML/JSX forms, and existing Playwright files.
- **Evidence (`packages/evidence`):** Run folders under `.veripath/runs/<run-id>/`, SHA-256 artifact digests in `manifest.json`, `latest.json` pointer resilient to deleted runs, git metadata capture, and `verifyReportBundle`.
- **Runner (`packages/runner`):** Playwright Chromium execution with isolated browser contexts per journey, navigation & 3xx redirect interception (`route.fetch({ maxRedirects: 0 })`) preventing outbound off-origin fetches, bounded timeouts, failure screenshots, `trace.zip`, console/pageerror/network 4xx-5xx capture (no request/response bodies stored), horizontal overflow check, `@axe-core/playwright` baseline support, and Playwright `.spec.ts` export.
- **Reporter (`packages/reporter`):** Terminal text, Markdown, JSON, and self-contained HTML (`index.html` with strict HTML escaping and zero external runtime assets).
- **MCP Server (`packages/mcp`):** Official `@modelcontextprotocol/sdk` stdio server exposing 9 bounded tools (`veripath_doctor`, `veripath_discover`, `veripath_list_journeys`, `veripath_run_journey`, `veripath_run_smoke`, `veripath_get_run`, `veripath_get_failure`, `veripath_compare_runs`, `veripath_export_playwright`) with zero shell execution.
- **CLI (`apps/cli`):** `init`, `doctor`, `discover`, `run`, `report`, `compare`, `verify-report`, `export`, `mcp`.
- **Demo Fixture & CI (`examples/demo-app`, `.github/workflows/ci.yml`, `integrations/github-action`):** Local HTTP fixture exercising passing, failing, timeout, XSS escaping, secret redaction, and off-origin redirect blocking scenarios.

---

## 3. Deferred Features (Post-v0.1 Roadmap)

- Firefox and WebKit browser execution (only Chromium is enabled in v0.1).
- Automated screenshot pixel-diff baseline comparisons.
- Reusable journey fragment includes/imports.
- Interactive storage-state login helper CLI flow.
- Additional framework-specific discovery adapters beyond Next.js, React Router, SvelteKit, static HTML, and basic Express route patterns.

---

## 4. Known Limitations & Residual Security Risks

- **Static discovery limitations:** `veripath discover` does not execute application code and can miss dynamic/client-computed routes.
- **Accessibility scope:** `@axe-core/playwright` catches automated baseline issues only and does not replace manual accessibility audits.
- **Local server command opt-in:** `--allow-server-command` executes `project.localServer.command` via a shell only when explicitly passed on the CLI; users must review `veripath.config.yml` before using `--allow-server-command` on untrusted repositories.
- **Playwright trace sensitivity:** While `steps.json`, `console.json`, `network.json`, `report.json`, `report.md`, and `index.html` apply credential redaction and omit request/response bodies, Playwright's binary `trace.zip` records DOM snapshots and network events internally. Do not share or upload `trace.zip` from authenticated non-disposable accounts.
- **Workspace publication note:** `veripath` (`apps/cli`) references `@veripath/*` via `workspace:*`; publishing to npm requires publishing the `@veripath/*` scoped packages alongside `veripath` (via `pnpm publish -r`) or bundling workspace packages before publishing.
