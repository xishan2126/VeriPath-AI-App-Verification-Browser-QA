# Troubleshooting

## Chromium executable is missing

Run:

```bash
pnpm --filter @veripath/runner exec playwright install chromium
```

On Linux CI environments, also pass `--with-deps`.

## Remote target rejected by config validation

Non-local targets require explicit authorization in `veripath.config.yml`:

```yaml
project:
  name: staging-app
  baseUrl: https://staging.example.com
  allowRemoteTarget: true
  authorizedTargetAcknowledgement: true
```

## Journey marked `NOT_CONFIGURED`

Check `statusReason` in `report.json` or terminal output. If a journey uses `${MY_ENV_VAR}`, ensure that environment variable is set before running VeriPath.

## Journey marked `BLOCKED` with `ORIGIN_BLOCKED`

The page navigated or redirected to an origin not listed in `project.allowedOrigins`. If the external origin is intentional and authorized, add it explicitly to `project.allowedOrigins`.
