---
name: veripath-verify
description: Verify configured web-app user journeys with VeriPath after code changes, inspect redacted failure evidence, and re-verify fixes without weakening assertions.
---

# VeriPath Verification Workflow

Follow these rules whenever verifying an application with VeriPath:

1. **Read the project's VeriPath config first:** Inspect `veripath.config.yml` before running anything so you know the configured target origin, profiles, and journeys.
2. **Choose relevant journeys from the diff:** Inspect the recent code diff and run only relevant configured journeys (e.g., `veripath_run_journey` or `veripath_run_smoke`), rather than running unrelated flows.
3. **Run after app changes:** Run VeriPath after modifying application code, not before and not as a substitute for unit tests or typechecks.
4. **Read failure evidence before editing code:** Call `veripath_get_failure` (or inspect `.veripath/runs/latest/`) to review the failing step, observed HTTP/console errors, and screenshot/trace paths before proposing a fix.
5. **Never weaken assertions to get green:** Do not delete, relax, or mark `skip: true` on a failing journey assertion just to force a `PASS` result.
6. **Re-run after fixing:** Re-run the exact same journey after applying a fix to confirm it transitions from `FAIL` to `PASS`.
7. **Report statuses honestly:** Always report `PASS`, `FAIL`, `SKIPPED`, `BLOCKED`, and `NOT_CONFIGURED` separately. Never claim all journeys passed if only a subset ran, and never claim an app is bug-free or secure.
8. **Keep artifacts local:** Never upload screenshots, Playwright traces, source code, storage state, or credentials externally unless the human explicitly requests it.
