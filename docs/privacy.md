# Privacy & Security Controls

VeriPath is designed to be local-first and safe by default:

1. **No remote uploads or telemetry:** All verification runs and evidence bundles stay on your local filesystem under `.veripath/runs/`.
2. **Target authorization:** Localhost origins (`127.0.0.1`, `localhost`, `::1`) are permitted by default. Non-local origins require both `project.allowRemoteTarget: true` and `project.authorizedTargetAcknowledgement: true`.
3. **Origin allowlist enforcement:** Playwright intercepts navigation requests and aborts redirects or links outside `project.allowedOrigins`, marking the journey `BLOCKED`.
4. **No raw credential persistence:** Passwords and tokens should be referenced as `${ENV_VAR}` in YAML. Resolved secrets, authorization headers, cookies, JWTs, API keys, and sensitive query parameters are redacted before reports or logs are written. Request and response bodies are not stored by default.
5. **Path traversal & symlink escape prevention:** Output directories, storage state paths, and report verification paths are confined inside the project root and validated with `fs.realpathSync`.
6. **Strict HTML escaping:** Untrusted page text, console errors, and URLs are escaped before rendering `index.html`.
7. **Safe regex validation:** Custom `report.redact` patterns are checked against nested quantifiers and length limits before compilation.
8. **Resource limits:** Configurable limits bound run duration, journey count, step count, screenshot count, log entries, and trace file size.
