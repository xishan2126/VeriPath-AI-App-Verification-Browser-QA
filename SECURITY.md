# Security Policy

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

If you discover a security issue in VeriPath (for example: origin allowlist bypass, HTML report XSS, path traversal/symlink escape, redaction bypass, or unintended command execution), please contact the maintainers privately via GitHub Security Advisories ("Report a vulnerability" on the repository Security tab).

Please include:

- Affected package and version
- Minimal reproduction config or steps
- Observed vs. expected security boundary behavior

## Security Design Guarantees

1. **Local-first by default:** VeriPath does not upload code, screenshots, traces, or telemetry to any external service.
2. **Origin allowlist enforcement:** Navigation and redirects outside `project.allowedOrigins` are aborted and marked `BLOCKED`.
3. **Remote target authorization:** Non-local targets require explicit `allowRemoteTarget: true` and `authorizedTargetAcknowledgement: true`.
4. **No arbitrary shell execution over MCP:** The MCP server never exposes a shell command tool.
5. **Credential & header redaction:** Authorization headers, cookies, passwords, JWTs, API keys, and sensitive query parameters are redacted before persistence; request/response bodies are not recorded by default.
6. **HTML escaping & path safety:** All untrusted page/console strings are HTML-escaped; all output paths are confined inside the project root with symlink escape checks.
