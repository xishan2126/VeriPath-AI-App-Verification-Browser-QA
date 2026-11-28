# CI & GitHub Actions

VeriPath provides both a repository CI workflow (`.github/workflows/ci.yml`) and a reusable composite action (`integrations/github-action/action.yml`).

## Composite Action Usage

```yaml
- uses: ./integrations/github-action
  with:
    config: veripath.config.yml
    url: http://127.0.0.1:3000
    profile: quick
    upload-artifacts: 'true'
```

When any required journey fails or is blocked, `veripath run` exits with code `1` while still saving and uploading `.veripath/runs/` evidence artifacts when `if: always()` is configured.
