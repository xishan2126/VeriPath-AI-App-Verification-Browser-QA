# Known Limitations

1. **Chromium only in v0.1:** Firefox and WebKit execution are not yet enabled in v0.1 (`browser.engines` requires `chromium`).
2. **Static discovery is advisory:** `veripath discover` scans common file and JSX/server patterns without executing code; it can miss dynamic, runtime-generated, or authenticated routes.
3. **Automated accessibility checks are partial:** `expect.a11y` uses `@axe-core/playwright` as a baseline and cannot prove full WCAG conformance or replace manual keyboard/screen-reader testing.
4. **No pixel-diff baseline engine in v0.1:** Responsive checks detect horizontal document overflow and landmark visibility and capture screenshots; automated screenshot pixel-diffing is deferred.
5. **Test data isolation:** VeriPath does not automatically provision or reset your application's database; use disposable test fixtures and local environments.
