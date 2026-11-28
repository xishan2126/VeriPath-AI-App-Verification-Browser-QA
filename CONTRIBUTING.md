# Contributing to VeriPath

Thank you for contributing to VeriPath!

## Prerequisites

- Node.js `>=22.13.0` (required by `pnpm@11.5.1`)
- `pnpm` (`11.x`)

## Local Setup

```bash
pnpm install
pnpm --filter @veripath/runner exec playwright install chromium
pnpm build
```

## Verification Commands

```bash
pnpm typecheck
pnpm lint
pnpm test:unit
pnpm test:integration
```

## Contribution Guidelines

- Keep core runner execution deterministic and independent of external LLM APIs.
- Never relax safety controls (origin allowlists, redaction, path traversal/symlink guards, or HTML escaping).
- Never commit `.veripath/`, `.env`, cookies, browser storage states, or private traces.
- Ensure `SKIPPED`, `BLOCKED`, and `NOT_CONFIGURED` statuses are never counted as `PASS`.
- Add unit tests for new schema, redaction, or policy rules and integration fixtures for new runner behaviors.
