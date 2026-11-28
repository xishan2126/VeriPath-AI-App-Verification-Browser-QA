# Changelog

All notable changes to this project will be documented in this file.

## [0.1.0] - 2026-11-28

### Added

- Initial MVP monorepo (`@veripath/core`, `@veripath/discovery`, `@veripath/evidence`, `@veripath/reporter`, `@veripath/runner`, `@veripath/mcp`, `veripath` CLI, and `examples/demo-app`).
- Strict versioned YAML config (`version: 1`) with Zod validation, safe regex checks, URL origin allowlist, and path/symlink safety.
- Deterministic Playwright Chromium journey runner with isolated per-journey contexts, bounded timeouts, failure screenshots, Playwright `trace.zip`, console/network error capture, responsive viewport overflow checks, and `@axe-core/playwright` baseline checks.
- Redaction engine for tokens, JWTs, API keys, passwords, sensitive query parameters, and headers.
- Evidence bundle with SHA-256 artifact digests (`manifest.json`), `report.json`, `report.md`, self-contained `index.html`, and `verify-report`.
- Run comparison (`veripath compare`) and standalone Playwright `.spec.ts` export (`veripath export`).
- Stdio MCP server (`veripath mcp` / `veripath-mcp`) with 9 bounded, Zod-validated tools and zero shell execution.
- GitHub Actions CI workflow and composite GitHub Action.
